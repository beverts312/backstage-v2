import { PermissionCriteria } from '@backstage/plugin-permission-common';
import {
  Finding,
  FindingList,
  FindingSort,
  FindingState,
  FindingType,
  normalizePolicyId,
  PolicyReference,
  PolicyResultStatus,
  PolicySeverity,
  PolicyTarget,
  PolicyTargetKind,
  ScanStatus,
  VULNERABILITY_SEVERITIES,
  VulnerabilitySeverity,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import { SecurityEntityAccess, SecurityEntityFilter } from '../permissions';
import { normalizeVulnerabilityId } from './vulnerabilities';

/** Which entities to read about. Those gone from the catalog are left out. */
export interface EntityScope {
  /** What the caller may see. Required, so that it can't be forgotten. */
  access: SecurityEntityAccess;
  entityRef?: string;
  /** This application, and what it is made of. */
  applicationRef?: string;
  /** Owned by one of these. */
  ownerRefs?: string[];
  kind?: PolicyTargetKind;
  types?: string[];
}

/** An entity that policies can apply to. */
export interface PostureEntity {
  entityRef: string;
  type?: string;
  vendor?: string;
}

/** The latest result of an enabled policy, from one source and scope. */
export interface PostureCheck {
  entityRef: string;
  policyId: string;
  source: string;
  scope: string;
  result: PolicyResultStatus;
  message?: string;
  checkedAt: Date;
  openFindings: number;
}

/** Filters for findings. Those that aren't set match every finding. */
export interface FindingFilter {
  entities: EntityScope;
  state: FindingState;
  type?: FindingType;
  severities?: VulnerabilitySeverity[];
  policyId?: string;
  vulnerabilityId?: string;
  firstSeenBefore?: Date;
}

export interface ListFindingsOptions extends FindingFilter {
  sort: FindingSort;
  limit: number;
  offset: number;
}

type DbTimestamp = Date | string | number;

interface FindingRow {
  id: string;
  entity_ref: string;
  source: string;
  scope: string;
  policy_id: string | null;
  policy_name: string;
  policy_category: string;
  policy_severity: PolicySeverity;
  vulnerability_id: string | null;
  summary: string | null;
  subject: string | null;
  message: string | null;
  occurrences: number;
  severity: VulnerabilitySeverity;
  cvss: number | null;
  package: string;
  installed: string | null;
  fixed: string | null;
  state: FindingState;
  first_seen_at: DbTimestamp;
  last_seen_at: DbTimestamp;
  resolved_at: DbTimestamp | null;
  reopened_at: DbTimestamp | null;
}

/** Of a vulnerability as it was reported, or else of the policy. */
const SEVERITY = 'coalesce(f.severity, p.severity)';

const toIso = (value: DbTimestamp) => new Date(value).toISOString();

const lower = (values: string[]) => values.map(value => value.toLowerCase());

/** Reads what is recorded about the entities that a caller may see. */
export class PostureStore {
  constructor(private readonly knex: Knex) {}

  async listEntities(scope: EntityScope): Promise<PostureEntity[]> {
    const rows = await this.knex('security_entities')
      .whereIn('entity_ref', this.refsIn(scope))
      .orderBy('entity_ref')
      .select('entity_ref', 'type', 'vendor');
    return rows.map(row => ({
      entityRef: row.entity_ref,
      ...(row.type && { type: row.type }),
      ...(row.vendor && { vendor: row.vendor }),
    }));
  }

  /**
   * What the applications in the scope are made of, themselves excluded. This
   * also has what the caller may not see, so only tell them that there is more.
   */
  async listMembers(
    scope: EntityScope,
  ): Promise<Array<{ applicationRef: string; entityRef: string }>> {
    const rows = await this.knex('security_application_members as m')
      .join('security_entities as e', 'e.entity_ref', 'm.entity_ref')
      .whereNull('e.removed_at')
      .whereIn('m.application_ref', this.refsIn(scope))
      .select('m.application_ref', 'm.entity_ref');
    return rows.map(row => ({
      applicationRef: row.application_ref,
      entityRef: row.entity_ref,
    }));
  }

  /** The policies that count, sorted by ID. */
  async listEnabledPolicies(): Promise<
    Array<PolicyReference & { targets: PolicyTarget[] }>
  > {
    const rows = await this.knex('security_policies as p')
      .join('security_policy_targets as t', 't.policy_id', 'p.id')
      .where('p.state', 'enabled')
      .orderBy(['p.normalized_id', 't.position'])
      .select(
        'p.id',
        'p.name',
        'p.category',
        'p.severity',
        't.kind',
        't.type',
        't.vendor',
      );
    const policies = new Map<
      string,
      PolicyReference & { targets: PolicyTarget[] }
    >();
    for (const { id, name, category, severity, kind, type, vendor } of rows) {
      const policy = policies.get(id) ?? {
        id,
        name,
        category,
        severity,
        targets: [] as PolicyTarget[],
      };
      policy.targets.push({
        kind,
        ...(type && { type }),
        ...(vendor && { vendor }),
      });
      policies.set(id, policy);
    }
    return [...policies.values()];
  }

  /**
   * The latest results of enabled policies, also where they don't apply. The
   * findings are matched here, as databases can be very slow to join them.
   */
  async listChecks(scope: EntityScope): Promise<PostureCheck[]> {
    const [rows, open] = await Promise.all([
      this.knex('security_policy_results')
        .whereIn('entity_ref', this.refsIn(scope))
        .whereIn(
          'policy_id',
          this.knex('security_policies')
            .where({ state: 'enabled' })
            .select('id'),
        )
        .select(),
      this.knex('security_findings')
        .where({ state: 'open' })
        .whereNotNull('policy_id')
        .whereIn('entity_ref', this.refsIn(scope))
        .groupBy('entity_ref', 'source', 'scope', 'policy_id')
        .select('entity_ref', 'source', 'scope', 'policy_id')
        .count({ count: '*' }),
    ]);
    const keyOf = (row: any) =>
      [row.entity_ref, row.source, row.scope, row.policy_id].join('\n');
    const counts = new Map(open.map(row => [keyOf(row), Number(row.count)]));
    return rows.map(row => ({
      entityRef: row.entity_ref,
      policyId: row.policy_id,
      source: row.source,
      scope: row.scope,
      result: row.result,
      ...(row.message && { message: row.message }),
      checkedAt: new Date(row.checked_at),
      openFindings: counts.get(keyOf(row)) ?? 0,
    }));
  }

  /** The open vulnerabilities, with each severity that was reported. */
  async listVulnerabilities(scope: EntityScope): Promise<
    Array<{
      entityRef: string;
      vulnerabilityId: string;
      severity: VulnerabilitySeverity;
    }>
  > {
    const rows = await this.knex('security_findings')
      .where({ state: 'open' })
      .whereNotNull('vulnerability_id')
      .whereIn('entity_ref', this.refsIn(scope))
      .distinct('entity_ref', 'vulnerability_id', 'severity');
    return rows.map(row => ({
      entityRef: row.entity_ref,
      vulnerabilityId: row.vulnerability_id,
      severity: row.severity,
    }));
  }

  /** The last scans, by source and scope. */
  async listScans(
    scope: EntityScope,
  ): Promise<Array<ScanStatus & { entityRef: string }>> {
    const rows = await this.knex('security_scans')
      .whereIn('entity_ref', this.refsIn(scope))
      .orderBy(['entity_ref', 'source', 'scope']);
    return rows.map(row => {
      const succeeded = row.succeeded_at && new Date(row.succeeded_at);
      const failed = row.failed_at && new Date(row.failed_at);
      return {
        entityRef: row.entity_ref,
        source: row.source,
        scope: row.scope,
        ...(succeeded && { succeededAt: succeeded.toISOString() }),
        ...(failed &&
          !(succeeded && succeeded >= failed) && {
            failedAt: failed.toISOString(),
            error: row.error,
          }),
      };
    });
  }

  /** Counts findings by severity. */
  async countFindings(
    filter: FindingFilter,
  ): Promise<Map<VulnerabilitySeverity, number>> {
    const rows: Array<{ severity: VulnerabilitySeverity; count: unknown }> =
      await this.findings(await this.withStoredId(filter))
        .groupByRaw(SEVERITY)
        .select(this.knex.raw(`${SEVERITY} as severity`))
        .count({ count: '*' });
    return new Map(rows.map(row => [row.severity, Number(row.count)]));
  }

  async listFindings(options: ListFindingsOptions): Promise<FindingList> {
    const { sort, limit, offset } = options;
    const query = this.findings(await this.withStoredId(options));
    const [{ count }] = await query.clone().count({ count: '*' });
    if (sort === 'severity') {
      query.orderByRaw(
        `case ${SEVERITY} ${VULNERABILITY_SEVERITIES.map(
          (severity, index) => `when '${severity}' then ${index}`,
        ).join(' ')} end`,
      );
    }
    const rows: FindingRow[] = await query
      .orderBy('f.first_seen_at', sort === 'newest' ? 'desc' : 'asc')
      .orderBy('f.id')
      .limit(limit)
      .offset(offset)
      .select(
        'f.*',
        this.knex.raw(`${SEVERITY} as severity`),
        'p.name as policy_name',
        'p.category as policy_category',
        'p.severity as policy_severity',
        'v.summary',
      );
    return { items: rows.map(toFinding), totalCount: Number(count) };
  }

  /** The filter with the ID that the vulnerability is stored under. */
  private async withStoredId<T extends FindingFilter>(filter: T): Promise<T> {
    if (filter.vulnerabilityId === undefined) {
      return filter;
    }
    const id = normalizeVulnerabilityId(filter.vulnerabilityId.trim());
    const alias = await this.knex('security_vulnerability_aliases')
      .where({ alias: id })
      .first();
    return { ...filter, vulnerabilityId: alias?.vulnerability_id ?? id };
  }

  /**
   * The findings that count: vulnerabilities, and failures of policies that are
   * enabled and apply to the entity, as `policyAppliesTo` says it.
   */
  private findings(filter: FindingFilter): Knex.QueryBuilder {
    const { state, type, severities, firstSeenBefore } = filter;
    const query = this.knex('security_findings as f')
      .join('security_entities as e', 'e.entity_ref', 'f.entity_ref')
      .leftJoin('security_policies as p', 'p.id', 'f.policy_id')
      .leftJoin('security_vulnerabilities as v', 'v.id', 'f.vulnerability_id')
      .where('f.state', state)
      .whereIn('f.entity_ref', this.refsIn(filter.entities))
      .where(or =>
        or
          .whereNotNull('f.vulnerability_id')
          .orWhere(policy =>
            policy
              .where('p.state', 'enabled')
              .whereExists(
                this.knex('security_policy_targets as t')
                  .select(this.knex.raw('1'))
                  .whereRaw('t.policy_id = f.policy_id')
                  .whereRaw("e.entity_ref like lower(t.kind) || ':%'")
                  .whereRaw('(t.type is null or t.type = e.type)')
                  .whereRaw('(t.vendor is null or t.vendor = e.vendor)'),
              ),
          ),
      );
    if (type) {
      query.whereNotNull(
        type === 'policy' ? 'f.policy_id' : 'f.vulnerability_id',
      );
    }
    if (severities?.length) {
      query.whereIn(this.knex.raw(SEVERITY) as any, severities);
    }
    if (filter.policyId !== undefined) {
      query.where('p.normalized_id', normalizePolicyId(filter.policyId));
    }
    if (filter.vulnerabilityId !== undefined) {
      query.where('f.vulnerability_id', filter.vulnerabilityId);
    }
    if (firstSeenBefore) {
      query.where('f.first_seen_at', '<', firstSeenBefore);
    }
    return query;
  }

  /** A subquery for the refs of the entities in a scope. */
  private refsIn(scope: EntityScope): Knex.QueryBuilder {
    const { access, entityRef, applicationRef, ownerRefs, kind, types } = scope;
    const query = this.knex('security_entities as s')
      .whereNull('s.removed_at')
      .select('s.entity_ref');
    if (access !== 'all') {
      query.where(allowed => this.applyCriteria(allowed, access));
    }
    if (entityRef !== undefined) {
      query.where('s.entity_ref', entityRef.toLowerCase());
    }
    if (applicationRef !== undefined) {
      const ref = applicationRef.toLowerCase();
      query.where(or =>
        or
          .where('s.entity_ref', ref)
          .orWhereIn(
            's.entity_ref',
            this.knex('security_application_members')
              .where({ application_ref: ref })
              .select('entity_ref'),
          ),
      );
    }
    if (ownerRefs?.length) {
      this.whereOwnedBy(query, lower(ownerRefs));
    }
    if (kind) {
      query.where('s.entity_ref', 'like', `${kind.toLowerCase()}:%`);
    }
    if (types?.length) {
      query.whereIn('s.type', lower(types));
    }
    return query;
  }

  private whereOwnedBy(query: Knex.QueryBuilder, ownerRefs: string[]) {
    query.whereIn(
      's.entity_ref',
      this.knex('security_entity_owners')
        .whereIn('owner_ref', ownerRefs)
        .select('entity_ref'),
    );
  }

  private applyCriteria(
    query: Knex.QueryBuilder,
    criteria: PermissionCriteria<SecurityEntityFilter>,
  ) {
    if ('allOf' in criteria) {
      for (const part of criteria.allOf) {
        query.where(sub => this.applyCriteria(sub, part));
      }
    } else if ('anyOf' in criteria) {
      query.where(any => {
        for (const part of criteria.anyOf) {
          any.orWhere(sub => this.applyCriteria(sub, part));
        }
      });
    } else if ('not' in criteria) {
      query.whereNot(sub => this.applyCriteria(sub, criteria.not));
    } else {
      this.whereOwnedBy(query, lower(criteria.claims));
    }
  }
}

function toFinding(row: FindingRow): Finding {
  return {
    id: row.id,
    type: row.policy_id ? 'policy' : 'vulnerability',
    entityRef: row.entity_ref,
    source: row.source,
    scope: row.scope,
    severity: row.severity,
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
        ...(row.cvss !== null && { cvss: row.cvss }),
        package: row.package,
        ...(row.installed && { installed: row.installed }),
        ...(row.fixed && { fixed: row.fixed }),
      },
    }),
    ...(row.subject && { subject: row.subject }),
    ...(row.message && { message: row.message }),
    occurrences: row.occurrences,
    state: row.state,
    firstSeenAt: toIso(row.first_seen_at),
    lastSeenAt: toIso(row.last_seen_at),
    ...(row.resolved_at && { resolvedAt: toIso(row.resolved_at) }),
    ...(row.reopened_at && { reopenedAt: toIso(row.reopened_at) }),
  };
}
