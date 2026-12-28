import {
  PolicyResultStatus,
  VULNERABILITY_SEVERITIES,
  VulnerabilitySeverity,
} from '@beverts312/backstage-plugin-security-common';
import { createHash } from 'node:crypto';

/** A reported result of a policy that is known. */
export interface PolicyResultInput {
  policyId: string;
  result: PolicyResultStatus;
  subject?: string;
  message?: string;
}

/** A reported vulnerability of a package. */
export interface VulnerabilityInput {
  id: string;
  /** CVE and GHSA IDs only. */
  aliases: string[];
  severity: VulnerabilitySeverity;
  cvss?: number;
  summary?: string;
  links: string[];
  package: string;
  installed?: string;
  fixed?: string;
  subject?: string;
}

/** What a report says about a finding, as columns of the database. */
export interface FindingColumns {
  policy_id: string | null;
  vulnerability_id: string | null;
  subject: string | null;
  message: string | null;
  occurrences: number;
  severity: VulnerabilitySeverity | null;
  cvss: number | null;
  package: string | null;
  installed: string | null;
  fixed: string | null;
}

/**
 * What makes a finding the same one in the next report from the same scan. It
 * has nothing that changes while the problem stays, such as the message or the
 * installed version.
 */
export function findingIdentity(
  finding: Pick<
    FindingColumns,
    'policy_id' | 'vulnerability_id' | 'package' | 'subject'
  >,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        finding.policy_id,
        finding.vulnerability_id,
        finding.package,
        finding.subject,
      ]),
    )
    .digest('hex');
}

/**
 * One result for each policy, as a scan can have several, such as one for each
 * file. A failure counts for more than an error, and that for more than a pass.
 */
export function mergePolicyResults(
  results: PolicyResultInput[],
): Map<string, PolicyResultInput> {
  const order: PolicyResultStatus[] = ['fail', 'error', 'pass'];
  const merged = new Map<string, PolicyResultInput>();
  for (const result of results) {
    const current = merged.get(result.policyId);
    if (
      !current ||
      order.indexOf(result.result) < order.indexOf(current.result)
    ) {
      merged.set(result.policyId, result);
    }
  }
  return merged;
}

/**
 * The findings of a report by their identity. Those that are the same finding
 * are counted as its occurrences, with the worst severity and every version.
 */
export function findingsOf(
  results: PolicyResultInput[],
  vulnerabilities: VulnerabilityInput[],
  /** The ID that each reported vulnerability ID has in the database. */
  vulnerabilityIds: Map<string, string>,
): Map<string, FindingColumns> {
  const findings = new Map<string, FindingColumns>();
  const add = (finding: FindingColumns) => {
    const identity = findingIdentity(finding);
    const current = findings.get(identity);
    findings.set(identity, current ? combine(current, finding) : finding);
  };

  for (const { policyId, result, subject, message } of results) {
    if (result === 'fail') {
      add({
        policy_id: policyId,
        vulnerability_id: null,
        subject: subject ?? null,
        message: message || null,
        occurrences: 1,
        severity: null,
        cvss: null,
        package: null,
        installed: null,
        fixed: null,
      });
    }
  }
  for (const vulnerability of vulnerabilities) {
    add({
      policy_id: null,
      vulnerability_id: vulnerabilityIds.get(vulnerability.id)!,
      subject: vulnerability.subject ?? null,
      message: null,
      occurrences: 1,
      severity: vulnerability.severity,
      cvss: vulnerability.cvss ?? null,
      package: vulnerability.package,
      installed: vulnerability.installed ?? null,
      fixed: vulnerability.fixed ?? null,
    });
  }
  return findings;
}

function combine(a: FindingColumns, b: FindingColumns): FindingColumns {
  const severities = VULNERABILITY_SEVERITIES.filter(
    severity => severity === a.severity || severity === b.severity,
  );
  const scores = [a.cvss, b.cvss].filter(score => score !== null);
  return {
    ...a,
    message: a.message ?? b.message,
    occurrences: a.occurrences + b.occurrences,
    severity: severities[0] ?? null,
    cvss: scores.length ? Math.max(...scores) : null,
    installed: joinVersions(a.installed, b.installed),
    fixed: joinVersions(a.fixed, b.fixed),
  };
}

function joinVersions(a: string | null, b: string | null): string | null {
  const versions = [a, b].flatMap(value => value?.split(', ') ?? []);
  return [...new Set(versions)].sort().join(', ') || null;
}
