import { Config, readDurationFromConfig } from '@backstage/config';
import { durationToMilliseconds } from '@backstage/types';
import {
  ApplicationPosture,
  Compliance,
  ComplianceCounts,
  complianceOf,
  EntityPosture,
  FindingList,
  Overview,
  ControlStatus,
  controlStatus,
  ControlStatusCounts,
  FrameworkPosture,
  FrameworkPostureList,
  policyAppliesTo,
  PolicyPosture,
  PolicyReference,
  PolicySeverityCounts,
  policyStatus,
  PolicyStatus,
  PolicyStatusCounts,
  PolicyTarget,
  PolicyTargetKind,
  PostureSummary,
  PostureSummaryList,
  SECURITY_ENTITY_KINDS,
  VULNERABILITY_SEVERITIES,
  VulnerabilitySeverity,
  VulnerabilitySeverityCounts,
} from '@beverts312/backstage-plugin-security-common';
import { isApplicationKind } from '../catalog/entities';
import { EntityScope } from '../database/entityScope';
import { FrameworkMapping } from '../database/FrameworkStore';
import {
  exemptionKey,
  ListFindingsOptions,
  PostureCheck,
  PostureEntity,
  PostureStore,
} from '../database/PostureStore';
import { SecurityEntityAccess } from '../permissions';

/** Reads `security.staleAfter`. */
export function readStaleAfterMs(config: Config): number {
  const key = 'security.staleAfter';
  return durationToMilliseconds(
    config.has(key) ? readDurationFromConfig(config, { key }) : { days: 30 },
  );
}

type EnabledPolicy = PolicyReference & { targets: PolicyTarget[] };

const STATUS_COUNTS: Record<PolicyStatus, keyof PolicyStatusCounts> = {
  pass: 'pass',
  fail: 'fail',
  exempt: 'exempt',
  error: 'error',
  stale: 'stale',
  'not-evaluated': 'notEvaluated',
};

const COMPLIANCE_COUNTS: Record<
  Compliance,
  Exclude<keyof ComplianceCounts, 'kind'>
> = {
  compliant: 'compliant',
  'non-compliant': 'nonCompliant',
  incomplete: 'incomplete',
  'not-applicable': 'notApplicable',
};

const CONTROL_COUNTS: Record<ControlStatus, keyof ControlStatusCounts> = {
  passing: 'passing',
  failing: 'failing',
  incomplete: 'incomplete',
  'not-evaluated': 'notEvaluated',
  'not-covered': 'notCovered',
  'not-applicable': 'notApplicable',
};

const noStatuses = (): PolicyStatusCounts => ({
  pass: 0,
  fail: 0,
  exempt: 0,
  error: 0,
  stale: 0,
  notEvaluated: 0,
});

/** Those that need someone's attention go first. */
const COMPLIANCE_ORDER: Compliance[] = [
  'non-compliant',
  'incomplete',
  'compliant',
  'not-applicable',
];

export interface ListEntitiesOptions {
  access: SecurityEntityAccess;
  compliance?: Compliance[];
  kinds?: PolicyTargetKind[];
  types?: string[];
  ownerRefs?: string[];
  limit: number;
  offset: number;
}

/** What an entity, or an application, adds up to. */
class Totals {
  readonly policies = noStatuses();
  readonly failing: PolicySeverityCounts = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  /** The worst severity of each vulnerability, where it isn't exempt. */
  readonly vulnerabilities = new Map<string, VulnerabilitySeverity>();
  /** Vulnerabilities that are exempt somewhere. */
  private readonly exempt = new Set<string>();
  lastScannedAt?: string;

  addPolicy(policy: PolicyReference, status: PolicyStatus) {
    this.policies[STATUS_COUNTS[status]]++;
    if (status === 'fail') {
      this.failing[policy.severity]++;
    }
  }

  addVulnerability(id: string, severity: VulnerabilitySeverity) {
    const current = this.vulnerabilities.get(id);
    const rank = (value: VulnerabilitySeverity) =>
      VULNERABILITY_SEVERITIES.indexOf(value);
    if (!current || rank(severity) < rank(current)) {
      this.vulnerabilities.set(id, severity);
    }
  }

  addExemptVulnerability(id: string) {
    this.exempt.add(id);
  }

  /** How many vulnerabilities are exempt wherever they were found. */
  countExempt(): number {
    return [...this.exempt].filter(id => !this.vulnerabilities.has(id)).length;
  }

  addScan(succeededAt: string | undefined) {
    if (
      succeededAt &&
      !(this.lastScannedAt && this.lastScannedAt > succeededAt)
    ) {
      this.lastScannedAt = succeededAt;
    }
  }

  add(other: Totals) {
    for (const key of Object.values(STATUS_COUNTS)) {
      this.policies[key] += other.policies[key];
    }
    for (const key of Object.keys(this.failing) as Array<
      keyof PolicySeverityCounts
    >) {
      this.failing[key] += other.failing[key];
    }
    other.vulnerabilities.forEach((severity, id) =>
      this.addVulnerability(id, severity),
    );
    other.exempt.forEach(id => this.exempt.add(id));
    this.addScan(other.lastScannedAt);
  }

  toSummary(
    entityRef: string,
    options?: { hasHiddenParts: boolean },
  ): PostureSummary {
    return {
      entityRef,
      compliance: complianceOf(this.policies, options),
      policies: this.policies,
      failing: this.failing,
      vulnerabilities: countSeverities(this.vulnerabilities.values()),
      exemptVulnerabilities: this.countExempt(),
      ...(this.lastScannedAt && { lastScannedAt: this.lastScannedAt }),
    };
  }
}

function countSeverities(
  severities: Iterable<VulnerabilitySeverity>,
): VulnerabilitySeverityCounts {
  const counts = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  for (const severity of severities) {
    counts[severity]++;
  }
  return counts;
}

type Stream = { source: string; scope: string };

const bySource = (a: Stream, b: Stream) =>
  a.source.localeCompare(b.source) || a.scope.localeCompare(b.scope);

const kindOf = (entityRef: string) => entityRef.split(':')[0];

/** By compliance, then by the worst failures, then by ref. */
function byWorst(a: PostureSummary, b: PostureSummary): number {
  const order = ({ compliance }: PostureSummary) =>
    COMPLIANCE_ORDER.indexOf(compliance);
  return (
    order(a) - order(b) ||
    b.failing.critical - a.failing.critical ||
    b.failing.high - a.failing.high ||
    b.failing.medium - a.failing.medium ||
    b.failing.low - a.failing.low ||
    (a.entityRef < b.entityRef ? -1 : 1)
  );
}

/**
 * Works out how entities and applications do on the enabled policies. Every
 * method takes what the caller may see, and only uses that.
 */
export class PostureService {
  constructor(
    private readonly options: { store: PostureStore; staleAfterMs: number },
  ) {}

  /** Whether an entity is known, and one that the caller may see. */
  async isVisible(
    entityRef: string,
    access: SecurityEntityAccess,
  ): Promise<boolean> {
    const found = await this.options.store.listEntities({ access, entityRef });
    return found.length > 0;
  }

  /** One entity by itself. Undefined if the caller may not see it. */
  async getEntity(
    entityRef: string,
    access: SecurityEntityAccess,
  ): Promise<EntityPosture | undefined> {
    const policies: PolicyPosture[] = [];
    const scope: EntityScope = { access, entityRef };
    const [totals, scans] = await Promise.all([
      this.evaluate(scope, (policy, status, checks) => {
        const { id, name, category, severity } = policy;
        policies.push({
          policy: { id, name, category, severity },
          status,
          checks: checks
            .map(({ entityRef: _, policyId, checkedAt, ...check }) => ({
              ...check,
              checkedAt: checkedAt.toISOString(),
            }))
            .sort(bySource),
        });
      }),
      this.options.store.listScans(scope),
    ]);
    const [entry] = totals;
    return (
      entry && {
        summary: entry[1].toSummary(entry[0]),
        policies,
        scans: scans.map(({ entityRef: _, ...scan }) => scan),
      }
    );
  }

  /** An application with its parts. Undefined if the caller may not see it. */
  async getApplication(
    applicationRef: string,
    access: SecurityEntityAccess,
  ): Promise<ApplicationPosture | undefined> {
    const [totals, members] = await Promise.all([
      this.evaluate({ access, applicationRef }),
      this.options.store.listMembers({ access, entityRef: applicationRef }),
    ]);
    const own = totals.get(applicationRef);
    if (!own) {
      return undefined;
    }
    const { total, hasHiddenParts } = rollUp(
      own,
      members.map(member => member.entityRef),
      totals,
    );
    const parts = [...totals].filter(([ref]) => ref !== applicationRef);
    return {
      summary: total.toSummary(applicationRef, { hasHiddenParts }),
      hasHiddenParts,
      parts: [
        own.toSummary(applicationRef),
        ...parts.map(([ref, part]) => part.toSummary(ref)),
      ],
    };
  }

  /** Counts over everything that the caller may see. */
  async getOverview(access: SecurityEntityAccess): Promise<Overview> {
    const { store } = this.options;
    const open = { entities: { access }, state: 'open' } as const;
    const [{ totals, summaries }, findings, exemptFindings] = await Promise.all(
      [
        this.summarize(access),
        store.countFindings({ ...open, exempt: false }),
        store.countFindings({ ...open, exempt: true }),
      ],
    );

    const everything = new Totals();
    totals.forEach(own => everything.add(own));
    const counts = new Map(
      SECURITY_ENTITY_KINDS.map(kind => [
        kind.toLowerCase(),
        {
          kind,
          compliant: 0,
          nonCompliant: 0,
          incomplete: 0,
          notApplicable: 0,
        } as ComplianceCounts,
      ]),
    );
    for (const { entityRef, compliance } of summaries) {
      counts.get(kindOf(entityRef))![COMPLIANCE_COUNTS[compliance]]++;
    }

    return {
      isLimited: access !== 'all',
      entities: [...counts.values()],
      openFindings: { ...countSeverities([]), ...Object.fromEntries(findings) },
      exemptFindings: [...exemptFindings.values()].reduce((a, b) => a + b, 0),
      vulnerabilities: countSeverities(everything.vulnerabilities.values()),
      exemptVulnerabilities: everything.countExempt(),
    };
  }

  /** What the overview counts, one by one and worst first. */
  async listEntities(
    options: ListEntitiesOptions,
  ): Promise<PostureSummaryList> {
    const { access, compliance, kinds, types, ownerRefs } = options;
    const { limit, offset } = options;
    const [{ summaries }, matching] = await Promise.all([
      this.summarize(access),
      // Only these are listed, but their parts may not match.
      this.options.store.listEntities({ access, types, ownerRefs }),
    ]);
    const refs = new Set(matching.map(({ entityRef }) => entityRef));
    const kindSet = new Set(kinds?.map(kind => kind.toLowerCase()));
    const items = summaries
      .filter(
        summary =>
          refs.has(summary.entityRef) &&
          (!kindSet.size || kindSet.has(kindOf(summary.entityRef))) &&
          (!compliance?.length || compliance.includes(summary.compliance)),
      )
      .sort(byWorst);
    return {
      items: items.slice(offset, offset + limit),
      totalCount: items.length,
    };
  }

  async listFindings(options: ListFindingsOptions): Promise<FindingList> {
    return this.options.store.listFindings(options);
  }

  /** How many controls of each framework have each status. */
  async listFrameworks(
    mappings: FrameworkMapping[],
    access: SecurityEntityAccess,
  ): Promise<FrameworkPostureList> {
    const countsOf = await this.countByPolicy(access);
    return {
      isLimited: access !== 'all',
      items: mappings.map(({ frameworkId, controls }) => {
        const counts = {
          passing: 0,
          failing: 0,
          incomplete: 0,
          notEvaluated: 0,
          notCovered: 0,
          notApplicable: 0,
        };
        for (const { policyIds } of controls) {
          counts[CONTROL_COUNTS[controlStatus(policyIds.map(countsOf))]]++;
        }
        return { frameworkId, controls: counts };
      }),
    };
  }

  /** The status of each control of a framework, and of its policies. */
  async getFramework(
    { controls }: Pick<FrameworkMapping, 'controls'>,
    access: SecurityEntityAccess,
  ): Promise<FrameworkPosture> {
    const countsOf = await this.countByPolicy(access);
    const policyIds = [...new Set(controls.flatMap(c => c.policyIds))].sort();
    return {
      isLimited: access !== 'all',
      controls: controls.map(control => ({
        controlId: control.controlId,
        status: controlStatus(control.policyIds.map(countsOf)),
      })),
      policies: policyIds.map(policyId => ({
        policyId,
        entities: countsOf(policyId),
      })),
    };
  }

  /** How many entities have each status for a policy. Each counts by itself. */
  private async countByPolicy(
    access: SecurityEntityAccess,
  ): Promise<(policyId: string) => PolicyStatusCounts> {
    const byPolicy = new Map<string, PolicyStatusCounts>();
    await this.evaluate({ access }, ({ id }, status) => {
      const counts = byPolicy.get(id) ?? noStatuses();
      counts[STATUS_COUNTS[status]]++;
      byPolicy.set(id, counts);
    });
    return policyId => byPolicy.get(policyId) ?? noStatuses();
  }

  /**
   * Everything that the caller may see. The summaries of systems and components
   * include their parts, and the totals don't.
   */
  private async summarize(
    access: SecurityEntityAccess,
  ): Promise<{ totals: Map<string, Totals>; summaries: PostureSummary[] }> {
    const [totals, members] = await Promise.all([
      this.evaluate({ access }),
      this.options.store.listMembers({ access }),
    ]);
    const partsOf = new Map<string, string[]>();
    for (const { applicationRef, entityRef } of members) {
      const parts = partsOf.get(applicationRef) ?? [];
      parts.push(entityRef);
      partsOf.set(applicationRef, parts);
    }
    const summaries = [...totals].map(([ref, own]) => {
      const { total, hasHiddenParts } = rollUp(
        own,
        isApplicationKind(kindOf(ref)) ? partsOf.get(ref) ?? [] : [],
        totals,
      );
      return total.toSummary(ref, { hasHiddenParts });
    });
    return { totals, summaries };
  }

  /** The totals of each entity by itself, sorted by ref. */
  private async evaluate(
    scope: EntityScope,
    onPolicy?: (
      policy: PolicyReference,
      status: PolicyStatus,
      checks: PostureCheck[],
    ) => void,
  ): Promise<Map<string, Totals>> {
    const { store, staleAfterMs } = this.options;
    const [entities, policies, checks, vulnerabilities, scans, exempt] =
      await Promise.all([
        store.listEntities(scope),
        store.listEnabledPolicies(),
        store.listChecks(scope),
        store.listVulnerabilities(scope),
        store.listScans(scope),
        store.listExempt(scope),
      ]);
    const now = new Date();

    const checksOf = new Map<string, Map<string, PostureCheck[]>>();
    for (const check of checks) {
      const byPolicy =
        checksOf.get(check.entityRef) ?? new Map<string, PostureCheck[]>();
      checksOf.set(check.entityRef, byPolicy);
      const others = byPolicy.get(check.policyId);
      if (others) {
        others.push(check);
      } else {
        byPolicy.set(check.policyId, [check]);
      }
    }

    const applying = applyingPolicies(policies);
    const totals = new Map(
      entities.map(entity => {
        const total = new Totals();
        for (const policy of applying(entity)) {
          const found = checksOf.get(entity.entityRef)?.get(policy.id) ?? [];
          const status = policyStatus(found, {
            now,
            staleAfterMs,
            exempt: exempt.has(
              exemptionKey(entity.entityRef, 'policy', policy.id),
            ),
          });
          total.addPolicy(policy, status);
          onPolicy?.(policy, status, found);
        }
        return [entity.entityRef, total];
      }),
    );
    for (const { entityRef, vulnerabilityId, severity } of vulnerabilities) {
      const total = totals.get(entityRef);
      if (
        exempt.has(exemptionKey(entityRef, 'vulnerability', vulnerabilityId))
      ) {
        total?.addExemptVulnerability(vulnerabilityId);
      } else {
        total?.addVulnerability(vulnerabilityId, severity);
      }
    }
    for (const { entityRef, succeededAt } of scans) {
      totals.get(entityRef)?.addScan(succeededAt);
    }
    return totals;
  }
}

/** Adds the parts that are in `visible` to the application's own totals. */
function rollUp(
  own: Totals,
  parts: string[],
  visible: Map<string, Totals>,
): { total: Totals; hasHiddenParts: boolean } {
  const total = new Totals();
  total.add(own);
  let hasHiddenParts = false;
  for (const ref of parts) {
    const part = visible.get(ref);
    if (part) {
      total.add(part);
    } else {
      hasHiddenParts = true;
    }
  }
  return { total, hasHiddenParts };
}

/** Finds the policies of an entity, once for each kind, type and vendor. */
function applyingPolicies(policies: EnabledPolicy[]) {
  const cache = new Map<string, EnabledPolicy[]>();
  return ({ entityRef, type, vendor }: PostureEntity) => {
    const kind = kindOf(entityRef);
    const key = JSON.stringify([kind, type, vendor]);
    const result =
      cache.get(key) ??
      policies.filter(p => policyAppliesTo(p.targets, { kind, type, vendor }));
    cache.set(key, result);
    return result;
  };
}
