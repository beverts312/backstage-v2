import { isDatabaseConflictError } from '@backstage/backend-plugin-api';
import { ConflictError, NotFoundError } from '@backstage/errors';
import {
  normalizePolicyId,
  Policy,
  POLICY_STATE_CHANGES,
  PolicyContent,
  PolicyList,
  PolicyRevisionList,
  PolicySeverity,
  PolicySnapshot,
  PolicyState,
  PolicyTarget,
  PolicyTargetKind,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';

const POLICIES = 'security_policies';
const NAMES = 'security_policy_names';
const TARGETS = 'security_policy_targets';
const REVISIONS = 'security_policy_revisions';

/** How many values to put in one `whereIn`. */
const BATCH_SIZE = 500;

/** Who makes a change, and why. */
export interface PolicyChange {
  authorRef: string;
  comment?: string;
}

/** Filters for listing policies. Those that aren't set match every policy. */
export interface ListPoliciesOptions {
  q?: string;
  categories?: string[];
  severities?: PolicySeverity[];
  states?: PolicyState[];
  /** Policies that can apply to such an entity. */
  target?: { kind?: PolicyTargetKind; type?: string; vendor?: string };
  limit: number;
  offset: number;
}

type DbTimestamp = Date | string | number;

interface PolicyRow {
  id: string;
  normalized_id: string;
  name: string;
  category: string;
  severity: PolicySeverity;
  description: string;
  remediation: string;
  state: PolicyState;
  revision: number;
  created_by: string;
  created_at: DbTimestamp;
  updated_by: string;
  updated_at: DbTimestamp;
}

interface NameRow {
  normalized_name: string;
  policy_id: string;
  name: string;
  position: number;
}

interface TargetRow {
  policy_id: string;
  position: number;
  kind: PolicyTargetKind;
  type: string | null;
  vendor: string | null;
}

interface RevisionRow {
  policy_id: string;
  revision: number;
  snapshot: string;
  author_ref: string;
  comment: string | null;
  created_at: DbTimestamp;
}

const toIso = (value: DbTimestamp) => new Date(value).toISOString();

const escapeLike = (value: string) => value.replace(/[\\%_]/g, c => `\\${c}`);

/** Content with its fields in a fixed order, to store and to compare. */
function contentOf(content: PolicyContent): PolicyContent {
  return {
    name: content.name,
    category: content.category,
    severity: content.severity,
    description: content.description,
    remediation: content.remediation,
    targets: content.targets.map(({ kind, type, vendor }) => ({
      kind,
      ...(type && { type }),
      ...(vendor && { vendor }),
    })),
    aliases: [...content.aliases],
  };
}

/**
 * The policies and their revisions. Every change makes a revision, and has to
 * be based on the current one. There is no way to delete a policy, so results
 * always have one to refer to.
 */
export class PolicyStore {
  constructor(private readonly knex: Knex) {}

  async getPolicy(id: string): Promise<Policy | undefined> {
    const row = await this.knex<PolicyRow>(POLICIES)
      .where({ normalized_id: normalizePolicyId(id) })
      .first();
    return row && (await this.withDetails(this.knex, [row]))[0];
  }

  /** Lists policies without their long texts, sorted by ID. */
  async listPolicies(options: ListPoliciesOptions): Promise<PolicyList> {
    const { q, categories, severities, states, target } = options;
    const query = this.knex<PolicyRow>(POLICIES);

    if (categories?.length) {
      query.whereIn('category', categories);
    }
    if (severities?.length) {
      query.whereIn('severity', severities);
    }
    if (states?.length) {
      query.whereIn('state', states);
    }
    if (target?.kind || target?.type || target?.vendor) {
      query.whereIn(
        'id',
        this.knex(TARGETS)
          .select('policy_id')
          .where(where => {
            if (target.kind) {
              where.where('kind', target.kind);
            }
            for (const column of ['type', 'vendor'] as const) {
              const value = target[column]?.toLowerCase();
              if (value) {
                where.where(or => or.whereNull(column).orWhere(column, value));
              }
            }
          }),
      );
    }
    const needle = q?.trim().toLowerCase();
    if (needle) {
      const like = [`%${escapeLike(needle)}%`, '\\'];
      query.where(or =>
        or
          .whereRaw('lower(name) like ? escape ?', like)
          .orWhereRaw('lower(description) like ? escape ?', like)
          .orWhereIn(
            'id',
            this.knex(NAMES)
              .select('policy_id')
              .whereRaw('normalized_name like ? escape ?', like),
          ),
      );
    }

    const [{ count }] = await query
      .clone()
      .count<Array<{ count: number | string }>>({ count: '*' });
    const rows: PolicyRow[] = await query
      .orderBy('normalized_id')
      .limit(options.limit)
      .offset(options.offset)
      .select('*');
    const policies = await this.withDetails(this.knex, rows);
    return {
      items: policies.map(({ description, remediation, ...rest }) => rest),
      totalCount: Number(count),
    };
  }

  /** Lists the revisions of a policy, newest first. */
  async listRevisions(
    id: string,
    options: { limit: number; offset: number },
  ): Promise<PolicyRevisionList> {
    const policy = await this.findRow(this.knex, id);
    const rows = await this.knex<RevisionRow>(REVISIONS)
      .where({ policy_id: policy.id })
      .orderBy('revision', 'desc')
      .limit(options.limit)
      .offset(options.offset);
    return {
      items: rows.map(row => ({
        revision: row.revision,
        snapshot: JSON.parse(row.snapshot) as PolicySnapshot,
        authorRef: row.author_ref,
        ...(row.comment && { comment: row.comment }),
        createdAt: toIso(row.created_at),
      })),
      // One is made for each number.
      totalCount: policy.revision,
    };
  }

  /**
   * Finds the policies that reported IDs mean, by their ID or an alias. An ID
   * that no policy has is left out. Use `policyAcceptsResults` on the state
   * before recording a result.
   */
  async resolveIds(
    ids: string[],
  ): Promise<Map<string, { policyId: string; state: PolicyState }>> {
    const byName = new Map<string, { policyId: string; state: PolicyState }>();
    const names = [...new Set(ids.map(normalizePolicyId))];
    for (let i = 0; i < names.length; i += BATCH_SIZE) {
      const rows = await this.knex(`${NAMES} as n`)
        .join(`${POLICIES} as p`, 'p.id', 'n.policy_id')
        .whereIn('n.normalized_name', names.slice(i, i + BATCH_SIZE))
        .select('n.normalized_name', 'p.id', 'p.state');
      for (const row of rows) {
        byName.set(row.normalized_name, { policyId: row.id, state: row.state });
      }
    }
    return new Map(
      ids.flatMap(id => {
        const policy = byName.get(normalizePolicyId(id));
        return policy ? [[id, policy] as const] : [];
      }),
    );
  }

  /** Creates a policy, as a draft. */
  async createPolicy(
    id: string,
    options: PolicyChange & { content: PolicyContent },
  ): Promise<Policy> {
    const content = contentOf(options.content);
    return this.write(async tx => {
      await this.assertNamesFree(tx, id, content.aliases);
      const now = new Date();
      await tx(POLICIES).insert({
        id,
        normalized_id: normalizePolicyId(id),
        ...contentColumns(content),
        state: 'draft',
        revision: 1,
        created_by: options.authorRef,
        created_at: now,
        updated_by: options.authorRef,
        updated_at: now,
      });
      await this.insertDetails(tx, id, content);
      return this.insertRevision(tx, id, options);
    });
  }

  /**
   * Replaces the content of a policy. If nothing is different, the policy stays
   * at its revision.
   */
  async updatePolicy(
    id: string,
    options: PolicyChange & { content: PolicyContent; baseRevision: number },
  ): Promise<Policy> {
    const content = contentOf(options.content);
    return this.write(async tx => {
      const row = await this.findRow(tx, id);
      assertCurrent(row, options.baseRevision);
      if (row.state === 'retired') {
        throw new ConflictError(
          `Policy '${row.id}' is retired. Disable it before you edit it`,
        );
      }
      const [current] = await this.withDetails(tx, [row]);
      if (JSON.stringify(contentOf(current)) === JSON.stringify(content)) {
        return current;
      }

      await this.advance(tx, row, options, contentColumns(content));
      await this.assertNamesFree(tx, row.id, content.aliases);
      await tx(NAMES).where({ policy_id: row.id }).delete();
      await tx(TARGETS).where({ policy_id: row.id }).delete();
      await this.insertDetails(tx, row.id, content);
      return this.insertRevision(tx, row.id, options);
    });
  }

  /** Changes the state of a policy, if `POLICY_STATE_CHANGES` allows it. */
  async changeState(
    id: string,
    options: PolicyChange & { state: PolicyState; baseRevision: number },
  ): Promise<Policy> {
    return this.write(async tx => {
      const row = await this.findRow(tx, id);
      assertCurrent(row, options.baseRevision);
      const allowed = POLICY_STATE_CHANGES[row.state];
      if (!allowed.includes(options.state)) {
        throw new ConflictError(
          `Policy '${row.id}' is ${
            row.state
          }, and can only change to ${allowed.join(' or ')}`,
        );
      }
      await this.advance(tx, row, options, { state: options.state });
      return this.insertRevision(tx, row.id, options);
    });
  }

  /** Runs a change. Losing a race for a name or an ID is a conflict too. */
  private async write<T>(fn: (tx: Knex.Transaction) => Promise<T>): Promise<T> {
    try {
      return await this.knex.transaction(fn);
    } catch (error) {
      if (isDatabaseConflictError(error)) {
        throw new ConflictError(
          'Another policy was given the same ID or alias just now',
        );
      }
      throw error;
    }
  }

  private async findRow(knex: Knex, id: string): Promise<PolicyRow> {
    const row = await knex<PolicyRow>(POLICIES)
      .where({ normalized_id: normalizePolicyId(id) })
      .first();
    if (!row) {
      throw new NotFoundError(`There is no policy '${id}'`);
    }
    return row;
  }

  /** Saves columns as the next revision, unless someone else was first. */
  private async advance(
    tx: Knex.Transaction,
    row: PolicyRow,
    change: PolicyChange,
    columns: Partial<PolicyRow>,
  ) {
    const updated = await tx<PolicyRow>(POLICIES)
      .where({ id: row.id, revision: row.revision })
      .update({
        ...columns,
        revision: row.revision + 1,
        updated_by: change.authorRef,
        updated_at: new Date(),
      });
    if (updated === 0) {
      throw staleError(row.id);
    }
  }

  private async assertNamesFree(
    tx: Knex.Transaction,
    policyId: string,
    aliases: string[],
  ) {
    const names = new Map(
      [policyId, ...aliases].map(name => [normalizePolicyId(name), name]),
    );
    if (names.size <= aliases.length) {
      throw new ConflictError(
        `Policy '${policyId}' can't have its own ID as an alias`,
      );
    }
    const taken = await tx<NameRow>(NAMES)
      .whereIn('normalized_name', [...names.keys()])
      .whereNot({ policy_id: policyId })
      .orderBy('normalized_name')
      .first();
    if (taken) {
      throw new ConflictError(
        `'${names.get(taken.normalized_name)}' is already ${
          taken.position === 0 ? 'the ID' : 'an alias'
        } of policy '${taken.policy_id}'`,
      );
    }
  }

  private async insertDetails(
    tx: Knex.Transaction,
    policyId: string,
    content: PolicyContent,
  ) {
    await tx(NAMES).insert(
      [policyId, ...content.aliases].map((name, position) => ({
        normalized_name: normalizePolicyId(name),
        policy_id: policyId,
        name,
        position,
      })),
    );
    await tx(TARGETS).insert(
      content.targets.map(({ kind, type, vendor }, position) => ({
        policy_id: policyId,
        position,
        kind,
        type: type ?? null,
        vendor: vendor ?? null,
      })),
    );
  }

  /** Records the policy as it is now, and returns it. */
  private async insertRevision(
    tx: Knex.Transaction,
    policyId: string,
    change: PolicyChange,
  ): Promise<Policy> {
    const [policy] = await this.withDetails(tx, [
      await this.findRow(tx, policyId),
    ]);
    const snapshot: PolicySnapshot = {
      content: contentOf(policy),
      state: policy.state,
    };
    await tx(REVISIONS).insert({
      policy_id: policy.id,
      revision: policy.revision,
      snapshot: JSON.stringify(snapshot),
      author_ref: change.authorRef,
      comment: change.comment?.trim() || null,
      created_at: new Date(policy.updatedAt),
    });
    return policy;
  }

  /** Adds the targets and aliases to policies. */
  private async withDetails(knex: Knex, rows: PolicyRow[]): Promise<Policy[]> {
    const ids = rows.map(row => row.id);
    const targets = new Map<string, PolicyTarget[]>(ids.map(id => [id, []]));
    const aliases = new Map<string, string[]>(ids.map(id => [id, []]));
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE);
      for (const { policy_id, kind, type, vendor } of await knex<TargetRow>(
        TARGETS,
      )
        .whereIn('policy_id', batch)
        .orderBy('position')) {
        targets
          .get(policy_id)!
          .push({ kind, ...(type && { type }), ...(vendor && { vendor }) });
      }
      for (const { policy_id, name } of await knex<NameRow>(NAMES)
        .whereIn('policy_id', batch)
        .where('position', '>', 0)
        .orderBy('position')) {
        aliases.get(policy_id)!.push(name);
      }
    }
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      category: row.category,
      severity: row.severity,
      description: row.description,
      remediation: row.remediation,
      targets: targets.get(row.id)!,
      aliases: aliases.get(row.id)!,
      state: row.state,
      revision: row.revision,
      createdBy: row.created_by,
      createdAt: toIso(row.created_at),
      updatedBy: row.updated_by,
      updatedAt: toIso(row.updated_at),
    }));
  }
}

function contentColumns(content: PolicyContent) {
  const { name, category, severity, description, remediation } = content;
  return { name, category, severity, description, remediation };
}

function staleError(policyId: string) {
  return new ConflictError(
    `Policy '${policyId}' was changed by someone else. Reload it and try again`,
  );
}

function assertCurrent(row: PolicyRow, baseRevision: number) {
  if (row.revision !== baseRevision) {
    throw staleError(row.id);
  }
}
