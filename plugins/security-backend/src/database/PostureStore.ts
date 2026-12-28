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
  ScanStatus,
  VULNERABILITY_SEVERITIES,
  VulnerabilitySeverity,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import { EntityScope, entityRefsIn } from './entityScope';
import { whereActive } from './ExemptionStore';
import { findStoredId } from './vulnerabilities';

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
  /** Whether they have an exemption that counts now. */
  exempt?: boolean;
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

/** Names what an exemption is about. */
export const exemptionKey = (
  entityRef: string,
  type: FindingType,
  id: string,
): string => JSON.stringify([entityRef, type, id]);

type Subject = Pick<
  FindingRow,
  'entity_ref' | 'policy_id' | 'vulnerability_id'
>;

const keyOfRow = (row: Subject) =>
  row.policy_id !== null
    ? exemptionKey(row.entity_ref, 'policy', row.policy_id)
    : exemptionKey(row.entity_ref, 'vulnerability', row.vulnerability_id!);

/** When the exemption for each thing ends: the last one, if there are several. */
function endsByKey(
  rows: Array<Subject & { ends_at: DbTimestamp }>,
): Map<string, Date> {
  const ends = new Map<string, Date>();
  for (const row of rows) {
    const key = keyOfRow(row);
    const end = new Date(row.ends_at);
    const other = ends.get(key);
    ends.set(key, other && other > end ? other : end);
  }
  return ends;
}

/** Reads what is recorded about the entities that a caller may see. */
export class PostureStore {
  constructor(private readonly knex: Knex) {}

  async listEntities(scope: EntityScope): Promise<PostureEntity[]> {
    const rows = await this.knex('security_entities')
      .whereIn('entity_ref', entityRefsIn(this.knex, scope))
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
      .whereIn('m.application_ref', entityRefsIn(this.knex, scope))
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
        .whereIn('entity_ref', entityRefsIn(this.knex, scope))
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
        .whereIn('entity_ref', entityRefsIn(this.knex, scope))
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
      .whereIn('entity_ref', entityRefsIn(this.knex, scope))
      .distinct('entity_ref', 'vulnerability_id', 'severity');
    return rows.map(row => ({
      entityRef: row.entity_ref,
      vulnerabilityId: row.vulnerability_id,
      severity: row.severity,
    }));
  }

  /** What has an exemption that counts now, as an `exemptionKey`. */
  async listExempt(scope: EntityScope): Promise<Set<string>> {
    const rows = await whereActive(
      this.knex('security_exemptions as x'),
    ).whereIn('x.entity_ref', entityRefsIn(this.knex, scope));
    return new Set(rows.map(keyOfRow));
  }

  /** The last scans, by source and scope. */
  async listScans(
    scope: EntityScope,
  ): Promise<Array<ScanStatus & { entityRef: string }>> {
    const rows = await this.knex('security_scans')
      .whereIn('entity_ref', entityRefsIn(this.knex, scope))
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
    const refs = [...new Set(rows.map(row => row.entity_ref))];
    const exemptions = await whereActive(
      this.knex('security_exemptions as x'),
    ).whereIn('x.entity_ref', refs);
    const ends = endsByKey(exemptions);
    return {
      items: rows.map(row => {
        const until = ends.get(keyOfRow(row));
        return {
          ...toFinding(row),
          ...(until && { exemptUntil: until.toISOString() }),
        };
      }),
      totalCount: Number(count),
    };
  }

  /** The filter with the ID that the vulnerability is stored under. */
  private async withStoredId<T extends FindingFilter>(filter: T): Promise<T> {
    const { vulnerabilityId } = filter;
    return vulnerabilityId === undefined
      ? filter
      : {
          ...filter,
          vulnerabilityId: await findStoredId(this.knex, vulnerabilityId),
        };
  }

  /**
   * The findings that count: vulnerabilities, and failures of policies that are
   * enabled and apply to the entity, as `policyAppliesTo` says it.
   */
  private findings(filter: FindingFilter): Knex.QueryBuilder {
    const { state, type, severities, firstSeenBefore, exempt } = filter;
    const query = this.knex('security_findings as f')
      .join('security_entities as e', 'e.entity_ref', 'f.entity_ref')
      .leftJoin('security_policies as p', 'p.id', 'f.policy_id')
      .leftJoin('security_vulnerabilities as v', 'v.id', 'f.vulnerability_id')
      .where('f.state', state)
      .whereIn('f.entity_ref', entityRefsIn(this.knex, filter.entities))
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
    if (exempt !== undefined) {
      const exemption = whereActive(this.knex('security_exemptions as x'))
        .select(this.knex.raw('1'))
        .whereRaw('x.entity_ref = f.entity_ref')
        .whereRaw(
          '(x.policy_id = f.policy_id or x.vulnerability_id = f.vulnerability_id)',
        );
      if (exempt) {
        query.whereExists(exemption);
      } else {
        query.whereNotExists(exemption);
      }
    }
    return query;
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
