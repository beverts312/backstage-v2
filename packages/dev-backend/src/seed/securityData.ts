import { resolvePackagePath } from '@backstage/backend-plugin-api';
import {
  CreateReportRequest,
  PolicyContent,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A policy in examples/security-policies.yaml. */
export interface SeedPolicy extends PolicyContent {
  id: string;
  state: PolicyState;
}

/** A report in examples/security-scans.yaml. */
export interface SeedScan
  extends Omit<CreateReportRequest, 'status' | 'completedAt'> {
  source: string;
  daysAgo: number;
}

const load = (name: string) =>
  parse(
    readFileSync(resolvePackagePath('dev-backend', 'examples', name), 'utf8'),
  );

export const loadSeedPolicies = (): SeedPolicy[] =>
  load('security-policies.yaml');

export const loadSeedScans = (): SeedScan[] => load('security-scans.yaml');

/** The report of a scan, as if it was completed `daysAgo` days before `now`. */
export function toReport(
  scan: SeedScan,
  now = Date.now(),
): CreateReportRequest {
  const { source: _, daysAgo, ...report } = scan;
  return {
    ...report,
    status: scan.error ? 'failed' : 'succeeded',
    completedAt: new Date(now - daysAgo * DAY_MS).toISOString(),
  };
}
