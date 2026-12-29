import type {
  Compliance,
  ControlStatus,
  PolicyResultStatus,
  PolicyStatus,
  PolicyStatusCounts,
  PolicyTarget,
} from './schema/openapi';

/**
 * Whether a policy with these targets applies to an entity. Case is ignored.
 *
 * @public
 */
export function policyAppliesTo(
  targets: PolicyTarget[],
  entity: { kind: string; type?: string; vendor?: string },
): boolean {
  const matches = (wanted: string | undefined, actual: string | undefined) =>
    !wanted || wanted.toLowerCase() === actual?.toLowerCase();
  return targets.some(
    ({ kind, type, vendor }) =>
      matches(kind, entity.kind) &&
      matches(type, entity.type) &&
      matches(vendor, entity.vendor),
  );
}

/**
 * The latest result of a policy on an entity, from one source and scope.
 *
 * @public
 */
export interface PolicyCheck {
  result: PolicyResultStatus;
  checkedAt: Date;
  /** Findings of the policy that are open, from the same source and scope. */
  openFindings: number;
}

/**
 * The status of a policy on an entity, from the results of every source and
 * scope. The worst one counts:
 *
 * 1. `fail`, or `exempt` if there is an exemption. Also if the failure is old,
 *    or its policy couldn't be checked since.
 * 2. `error`, if one couldn't be checked.
 * 3. `stale`, if one passed too long ago.
 * 4. `pass`.
 *
 * Without results it is `not-evaluated`.
 *
 * @public
 */
export function policyStatus(
  checks: PolicyCheck[],
  options: { now: Date; staleAfterMs: number; exempt?: boolean },
): PolicyStatus {
  const { now, staleAfterMs, exempt } = options;
  if (checks.length === 0) {
    return 'not-evaluated';
  }
  if (checks.some(c => c.result === 'fail' || c.openFindings > 0)) {
    return exempt ? 'exempt' : 'fail';
  }
  if (checks.some(c => c.result === 'error')) {
    return 'error';
  }
  const staleBefore = now.getTime() - staleAfterMs;
  return checks.some(c => c.checkedAt.getTime() < staleBefore)
    ? 'stale'
    : 'pass';
}

/**
 * Whether an entity or application is compliant, from how many of its enabled
 * policies have each status:
 *
 * - `non-compliant` if any policy fails without an exemption;
 * - `incomplete` if none is known to fail, but some have an error, are stale or
 *   weren't evaluated, or there are results that the caller may not see;
 * - `compliant` if every policy passes or is exempt;
 * - `not-applicable` if no policy applies to it.
 *
 * @public
 */
export function complianceOf(
  counts: PolicyStatusCounts,
  options: { hasHiddenParts?: boolean } = {},
): Compliance {
  if (counts.fail > 0) {
    return 'non-compliant';
  }
  if (
    options.hasHiddenParts ||
    counts.error + counts.stale + counts.notEvaluated > 0
  ) {
    return 'incomplete';
  }
  return counts.pass + counts.exempt > 0 ? 'compliant' : 'not-applicable';
}

/**
 * The status of a control of a framework, from how many entities have each
 * status for each of its enabled policies:
 *
 * 1. `not-covered` if it has no enabled policy.
 * 2. `failing` if any entity fails one without an exemption.
 * 3. `not-applicable` if its policies apply to no entity.
 * 4. `not-evaluated` if there are no results at all.
 * 5. `incomplete` if some results are missing, stale or have an error.
 * 6. `passing` if everything passes or is exempt.
 *
 * Only the last one is good news. This says how the policies do, and not
 * whether they are enough for the control.
 *
 * @public
 */
export function controlStatus(policies: PolicyStatusCounts[]): ControlStatus {
  if (policies.length === 0) {
    return 'not-covered';
  }
  const sum = (...keys: Array<keyof PolicyStatusCounts>) =>
    policies.reduce(
      (total, counts) => keys.reduce((n, key) => n + counts[key], total),
      0,
    );
  if (sum('fail') > 0) {
    return 'failing';
  }
  const found = sum('pass', 'exempt', 'error', 'stale');
  if (found === 0) {
    return sum('notEvaluated') > 0 ? 'not-evaluated' : 'not-applicable';
  }
  return sum('error', 'stale', 'notEvaluated') > 0 ? 'incomplete' : 'passing';
}
