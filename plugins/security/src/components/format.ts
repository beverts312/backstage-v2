import {
  Compliance,
  PolicySeverityCounts,
  PolicyState,
  PolicyTarget,
  PostureSummary,
  PolicyStatus,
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

export const STATES: Record<PolicyState, { label: string; color?: Color }> = {
  draft: { label: 'Draft', color: 'secondary' },
  enabled: { label: 'Enabled' },
  disabled: { label: 'Disabled', color: 'secondary' },
  retired: { label: 'Retired', color: 'secondary' },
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

/** The CVEs of an entity. Without a scan that worked, nobody knows. */
export const formatVulnerabilities = (summary: PostureSummary) =>
  summary.lastScannedAt
    ? formatSeverities(summary.vulnerabilities)
    : 'Not scanned';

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
