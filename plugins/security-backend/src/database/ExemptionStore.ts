import { Config, readDurationFromConfig } from '@backstage/config';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';
import {
  Exemption,
  ExemptionList,
  ExemptionReason,
  ExemptionState,
  ExemptionStep,
  normalizePolicyId,
  policyAppliesTo,
  PolicySeverity,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { EntityScope, entityRefsIn } from './entityScope';
import { findStoredId, lockVulnerabilities } from './vulnerabilities';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads `security.exemptions.maxDuration`. */
export function readMaxExemptionMs(config: Config): number {
  const key = 'security.exemptions.maxDuration';
  return durationToMilliseconds(
    // Enough for the same date next year, also in a leap year.
    config.has(key) ? readDurationFromConfig(config, { key }) : { days: 366 },
  );
}

/** What to exempt an entity from, why and for how long. */
export interface ExemptionInput {
  entityRef: string;
  /** Either this or a vulnerability. */
  policyId?: string;
  vulnerabilityId?: string;
  reason: ExemptionReason;
  comment: string;
  startsAt?: Date;
  endsAt: Date;
}

/** What to do with an exemption. */
export type ExemptionDecision = 'approve' | 'reject' | 'revoke';

/** Filters for exemptions. Those that aren't set match every exemption. */
export interface ListExemptionsOptions {
  entities: EntityScope;
  id?: string;
  states?: ExemptionState[];
  policyId?: string;
  vulnerabilityId?: string;
  endsBefore?: Date;
  sort: 'newest' | 'ending';
  limit: number;
  offset: number;
}

type DbTimestamp = Date | string | number;

interface ExemptionRow {
  id: string;
  entity_ref: string;
  policy_id: string | null;
  policy_name: string;
  policy_category: string;
  policy_severity: PolicySeverity;
  vulnerability_id: string | null;
  summary: string | null;
  reason: ExemptionReason;
  starts_at: DbTimestamp;
  ends_at: DbTimestamp;
  requested_by: string;
  requested_at: DbTimestamp;
  request_comment: string;
  decision: 'approve' | 'reject' | null;
  decided_by: string | null;
  decided_at: DbTimestamp | null;
  decision_comment: string | null;
  revoked_by: string | null;
  revoked_at: DbTimestamp | null;
  revocation_comment: string | null;
}

const toIso = (value: DbTimestamp) => new Date(value).toISOString();

/** Limits a query on exemptions, called `x`, to those in a state. */
function whereState(
  query: Knex.QueryBuilder,
  state: ExemptionState,
  now: Date,
): Knex.QueryBuilder {
  switch (state) {
    case 'requested':
      return query.whereNull('x.decision').where('x.ends_at', '>', now);
    case 'rejected':
      return query.where('x.decision', 'reject');
    case 'revoked':
      return query.whereNotNull('x.revoked_at');
    case 'ended':
      return query
        .where('x.ends_at', '<=', now)
        .whereNull('x.revoked_at')
        .where(or =>
          or.whereNull('x.decision').orWhere('x.decision', 'approve'),
        );
    default:
      return query
        .where('x.decision', 'approve')
        .whereNull('x.revoked_at')
        .where('x.ends_at', '>', now)
        .where('x.starts_at', state === 'scheduled' ? '>' : '<=', now);
  }
}

/** Limits a query on exemptions, called `x`, to those that count now. */
export const whereActive = (query: Knex.QueryBuilder): Knex.QueryBuilder =>
  whereState(query, 'active', new Date());

/** The same as `whereState` says it. */
function stateOf(row: ExemptionRow, now: Date): ExemptionState {
  if (row.revoked_at !== null) {
    return 'revoked';
  }
  if (row.decision === 'reject') {
    return 'rejected';
  }
  if (new Date(row.ends_at) <= now) {
    return 'ended';
  }
  if (row.decision === null) {
    return 'requested';
  }
  return new Date(row.starts_at) > now ? 'scheduled' : 'active';
}

/** The states in which something can be done with an exemption. */
const ALLOWED_IN: Record<ExemptionDecision, ExemptionState[]> = {
  approve: ['requested'],
  reject: ['requested'],
  revoke: ['scheduled', 'active'],
};

/**
 * The exemptions, with who did what and why. Their state follows from that and
 * the time, so they start and end by themselves.
 */
export class ExemptionStore {
  constructor(
    private readonly knex: Knex,
    private readonly options: { maxDurationMs: number },
  ) {}

  /** Lists exemptions of the entities in the scope. */
  async listExemptions(options: ListExemptionsOptions): Promise<ExemptionList> {
    const { states, policyId, vulnerabilityId, endsBefore, sort } = options;
    const now = new Date();
    const query = this.exemptions(this.knex).whereIn(
      'x.entity_ref',
      entityRefsIn(this.knex, options.entities),
    );
    if (states?.length) {
      query.where(any => {
        for (const state of states) {
          any.orWhere(sub => {
            whereState(sub, state, now);
          });
        }
      });
    }
    if (policyId !== undefined) {
      query.where('p.normalized_id', normalizePolicyId(policyId));
    }
    if (vulnerabilityId !== undefined) {
      query.where(
        'x.vulnerability_id',
        await findStoredId(this.knex, vulnerabilityId),
      );
    }
    if (endsBefore) {
      query.where('x.ends_at', '<', endsBefore);
    }

    const [{ count }] = await query.clone().count({ count: '*' });
    const rows: ExemptionRow[] = await query
      .orderBy(
        sort === 'ending' ? 'x.ends_at' : 'x.requested_at',
        sort === 'ending' ? 'asc' : 'desc',
      )
      .orderBy('x.id')
      .limit(options.limit)
      .offset(options.offset)
      .select(this.columns());
    return {
      items: rows.map(row => toExemption(row, now)),
      totalCount: Number(count),
    };
  }

  /**
   * Requests an exemption. Whether the author may do that has to be checked
   * before.
   */
  async request(input: ExemptionInput, authorRef: string): Promise<Exemption> {
    const now = new Date();
    const { endsAt, reason, comment } = input;
    const startsAt =
      input.startsAt && input.startsAt > now ? input.startsAt : now;
    if (endsAt <= now) {
      throw new InputError('endsAt: Must be in the future');
    }
    const { maxDurationMs } = this.options;
    // The last day counts in full, wherever the author is.
    if (endsAt.getTime() - startsAt.getTime() > maxDurationMs + DAY_MS) {
      const days = Math.floor(maxDurationMs / DAY_MS);
      throw new InputError(
        `endsAt: An exemption can last at most ${days} days`,
      );
    }

    return this.knex.transaction(async tx => {
      if (input.vulnerabilityId !== undefined) {
        await lockVulnerabilities(tx);
      }
      // Requests for the same entity take turns, so none is made twice.
      const entity = await tx('security_entities')
        .where({ entity_ref: input.entityRef.toLowerCase() })
        .whereNull('removed_at')
        .forUpdate()
        .first();
      if (!entity) {
        throw new NotFoundError(`There is no entity '${input.entityRef}'`);
      }
      const entityRef: string = entity.entity_ref;
      const subject =
        input.policyId !== undefined
          ? await findPolicy(tx, input.policyId, entity)
          : await findVulnerability(tx, input.vulnerabilityId!, entityRef);
      const waiting = await whereState(
        tx('security_exemptions as x')
          .where('x.entity_ref', entityRef)
          .where(subject),
        'requested',
        now,
      ).first();
      if (waiting) {
        throw new ConflictError(
          `A request for '${
            input.policyId ?? input.vulnerabilityId
          }' on '${entityRef}' is already waiting for a decision`,
        );
      }

      const id = randomUUID();
      await tx('security_exemptions').insert({
        id,
        entity_ref: entityRef,
        ...subject,
        reason,
        starts_at: startsAt,
        ends_at: endsAt,
        requested_by: authorRef,
        requested_at: now,
        request_comment: comment,
      });
      return this.get(tx, id);
    });
  }

  /**
   * Approves, rejects or revokes an exemption of an entity in the scope, if its
   * state allows that.
   */
  async decide(
    id: string,
    options: {
      entities: EntityScope;
      decision: ExemptionDecision;
      authorRef: string;
      comment: string;
    },
  ): Promise<Exemption> {
    const { decision, authorRef, comment, entities } = options;
    return this.knex.transaction(async tx => {
      const now = new Date();
      const isUuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
      const row: ExemptionRow | undefined = isUuid
        ? await tx('security_exemptions')
            .where({ id: id.toLowerCase() })
            .whereIn('entity_ref', entityRefsIn(tx, entities))
            .forUpdate()
            .first()
        : undefined;
      if (!row) {
        throw new NotFoundError(`There is no exemption '${id}'`);
      }
      const state = stateOf(row, now);
      if (!ALLOWED_IN[decision].includes(state)) {
        throw new ConflictError(
          `Can't ${decision} this exemption, as it is ${state}`,
        );
      }
      await tx('security_exemptions')
        .where({ id: row.id })
        .update(
          decision === 'revoke'
            ? {
                revoked_by: authorRef,
                revoked_at: now,
                revocation_comment: comment,
              }
            : {
                decision,
                decided_by: authorRef,
                decided_at: now,
                decision_comment: comment,
              },
        );
      return this.get(tx, row.id);
    });
  }

  private async get(tx: Knex, id: string): Promise<Exemption> {
    const row = await this.exemptions(tx)
      .where('x.id', id)
      .select(this.columns())
      .first();
    return toExemption(row, new Date());
  }

  private exemptions(knex: Knex): Knex.QueryBuilder {
    return knex('security_exemptions as x')
      .leftJoin('security_policies as p', 'p.id', 'x.policy_id')
      .leftJoin('security_vulnerabilities as v', 'v.id', 'x.vulnerability_id');
  }

  private columns() {
    return [
      'x.*',
      'p.name as policy_name',
      'p.category as policy_category',
      'p.severity as policy_severity',
      'v.summary',
    ];
  }
}

type Subject = { policy_id: string } | { vulnerability_id: string };

/** A policy that applies to the entity. */
async function findPolicy(
  tx: Knex.Transaction,
  policyId: string,
  entity: { entity_ref: string; type: string | null; vendor: string | null },
): Promise<Subject> {
  const policy = await tx('security_policies')
    .where({ normalized_id: normalizePolicyId(policyId) })
    .first();
  if (!policy) {
    throw new InputError(`policyId: There is no policy '${policyId}'`);
  }
  if (policy.state === 'retired') {
    throw new InputError(`policyId: Policy '${policy.id}' is retired`);
  }
  const targets = await tx('security_policy_targets').where({
    policy_id: policy.id,
  });
  const applies = policyAppliesTo(
    targets.map(({ kind, type, vendor }) => ({
      kind,
      ...(type && { type }),
      ...(vendor && { vendor }),
    })),
    {
      kind: entity.entity_ref.split(':')[0],
      ...(entity.type && { type: entity.type }),
      ...(entity.vendor && { vendor: entity.vendor }),
    },
  );
  if (!applies) {
    throw new InputError(
      `policyId: Policy '${policy.id}' doesn't apply to '${entity.entity_ref}'`,
    );
  }
  return { policy_id: policy.id };
}

/** A vulnerability that was found in the entity, also if it is resolved. */
async function findVulnerability(
  tx: Knex.Transaction,
  vulnerabilityId: string,
  entityRef: string,
): Promise<Subject> {
  const id = await findStoredId(tx, vulnerabilityId);
  const finding = await tx('security_findings')
    .where({ entity_ref: entityRef, vulnerability_id: id })
    .first();
  if (!finding) {
    throw new InputError(
      `vulnerabilityId: '${vulnerabilityId}' was not found in '${entityRef}'`,
    );
  }
  return { vulnerability_id: id };
}

function toExemption(row: ExemptionRow, now: Date): Exemption {
  const step = (
    action: ExemptionStep['action'] | null,
    by: string | null,
    at: DbTimestamp | null,
    comment: string | null,
  ): ExemptionStep[] =>
    action && by && at !== null
      ? [
          {
            action,
            authorRef: by,
            comment: comment ?? '',
            createdAt: toIso(at),
          },
        ]
      : [];
  return {
    id: row.id,
    entityRef: row.entity_ref,
    ...(row.policy_id && {
      policy: {
        id: row.policy_id,
        name: row.policy_name,
        category: row.policy_category,
        severity: row.policy_severity,
      },
    }),
    ...(row.vulnerability_id && {
      vulnerability: {
        id: row.vulnerability_id,
        ...(row.summary && { summary: row.summary }),
      },
    }),
    reason: row.reason,
    state: stateOf(row, now),
    startsAt: toIso(row.starts_at),
    endsAt: toIso(row.ends_at),
    steps: [
      ...step(
        'request',
        row.requested_by,
        row.requested_at,
        row.request_comment,
      ),
      ...step(
        row.decision,
        row.decided_by,
        row.decided_at,
        row.decision_comment,
      ),
      ...step('revoke', row.revoked_by, row.revoked_at, row.revocation_comment),
    ],
  };
}
