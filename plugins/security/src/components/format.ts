import {
  Compliance,
  ControlStatus,
  ExemptionReason,
  ExemptionState,
  PolicySeverityCounts,
  PolicyState,
  PolicyTarget,
  PostureSummary,
  PolicyStatus,
  VulnerabilityFix,
  VulnerabilitySeverity,
  VulnerabilitySeverityCounts,
} from '@beverts312/backstage-plugin-security-common';

type Color = 'success' | 'danger' | 'warning' | 'info' | 'secondary';

export const COMPLIANCE: Record<Compliance, { label: string; color: Color }> = {
  compliant: { label: 'Compliant', color: 'success' },
  'non-compliant': { label: 'Not compliant', color: 'danger' },
  incomplete: { label: 'Not fully checked', color: 'warning' },
  'not-applicable': { label: 'No policies apply', color: 'secondary' },
};

/** In the order they are shown: what needs someone's attention first. */
export const STATUSES: Record<PolicyStatus, { label: string; color: Color }> = {
  fail: { label: 'Fails', color: 'danger' },
  error: { label: 'Check failed', color: 'warning' },
  stale: { label: 'Out of date', color: 'warning' },
  'not-evaluated': { label: 'Not evaluated', color: 'secondary' },
  exempt: { label: 'Exempt', color: 'info' },
  pass: { label: 'Passes', color: 'success' },
};

/** In the order they are shown. Only the last one is good news. */
export const CONTROL_STATUSES: Record<
  ControlStatus,
  { label: string; color: Color }
> = {
  failing: { label: 'Failing', color: 'danger' },
  incomplete: { label: 'Not fully checked', color: 'warning' },
  'not-evaluated': { label: 'Not evaluated', color: 'warning' },
  'not-covered': { label: 'Not covered', color: 'warning' },
  'not-applicable': { label: 'Nothing to check', color: 'secondary' },
  passing: { label: 'Passing', color: 'success' },
};

export const SEVERITIES: Record<
  VulnerabilitySeverity,
  { label: string; color: Color }
> = {
  critical: { label: 'Critical', color: 'danger' },
  high: { label: 'High', color: 'danger' },
  medium: { label: 'Medium', color: 'warning' },
  low: { label: 'Low', color: 'secondary' },
  unknown: { label: 'Unknown', color: 'secondary' },
};

export const FIXES: Record<VulnerabilityFix, { label: string; color?: Color }> =
  {
    all: { label: 'Available' },
    some: { label: 'For some packages', color: 'warning' },
    none: { label: 'No known fix', color: 'secondary' },
  };

/** `1 entity`, `2 entities` */
export const countOf = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export const STATES: Record<PolicyState, { label: string; color?: Color }> = {
  draft: { label: 'Draft', color: 'secondary' },
  enabled: { label: 'Enabled' },
  disabled: { label: 'Disabled', color: 'secondary' },
  retired: { label: 'Retired', color: 'secondary' },
};

export const EXEMPTION_STATES: Record<
  ExemptionState,
  { label: string; color?: Color }
> = {
  requested: { label: 'Waiting for a decision', color: 'warning' },
  scheduled: { label: 'Approved, not started' },
  active: { label: 'In effect', color: 'info' },
  ended: { label: 'Ended', color: 'secondary' },
  rejected: { label: 'Rejected', color: 'secondary' },
  revoked: { label: 'Revoked', color: 'secondary' },
};

export const EXEMPTION_REASONS: Record<ExemptionReason, string> = {
  'accepted-risk': 'Accepted risk',
  'to-be-decommissioned': 'To be decommissioned',
  'proof-of-concept': 'Proof of concept',
  'false-positive': 'False positive',
  other: 'Other',
};

/** `Resource: database (aws)` */
export const formatTarget = ({ kind, type, vendor }: PolicyTarget) =>
  [kind, type && `: ${type}`, vendor && ` (${vendor})`]
    .filter(Boolean)
    .join('');

export const formatDate = (time: string) =>
  new Date(time).toLocaleDateString(undefined, { dateStyle: 'medium' });

export const formatTime = (time: string) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/**
 * The CVEs of an entity, with how many of them are exempt. Without a scan that
 * worked, nobody knows.
 */
export function formatVulnerabilities(summary: PostureSummary): string {
  const { lastScannedAt, vulnerabilities, exemptVulnerabilities } = summary;
  if (!lastScannedAt) {
    return 'Not scanned';
  }
  const counts = formatSeverities(vulnerabilities);
  return exemptVulnerabilities
    ? `${counts}, and ${exemptVulnerabilities} exempt`
    : counts;
}

/** `{ critical: 1, high: 0, low: 2 }` → `1 critical, 2 low`, or `None`. */
export function formatSeverities(
  counts: PolicySeverityCounts | VulnerabilitySeverityCounts,
): string {
  const all: Partial<VulnerabilitySeverityCounts> = counts;
  return (
    (Object.keys(SEVERITIES) as VulnerabilitySeverity[])
      .filter(severity => all[severity])
      .map(severity =>
        severity === 'unknown'
          ? `${all[severity]} of unknown severity`
          : `${all[severity]} ${severity}`,
      )
      .join(', ') || 'None'
  );
}
