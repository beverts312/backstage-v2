import { resolvePackagePath } from '@backstage/backend-plugin-api';
import {
  CreateReportRequest,
  DecideExemptionRequest,
  FrameworkContent,
  PolicyContent,
  PolicyState,
  RequestExemptionRequest,
} from '@beverts312/backstage-plugin-security-common';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A policy in examples/security-policies.yaml. */
export interface SeedPolicy extends PolicyContent {
  id: string;
  state: PolicyState;
}

/** A framework in examples/security-frameworks.yaml. */
export interface SeedFramework extends FrameworkContent {
  id: string;
}

/** A report in examples/security-scans.yaml. */
export interface SeedScan
  extends Omit<CreateReportRequest, 'status' | 'completedAt'> {
  source: string;
  daysAgo: number;
}

/** An exemption in examples/security-exemptions.yaml. */
export interface SeedExemption
  extends Omit<RequestExemptionRequest, 'startsAt' | 'endsAt'> {
  requestedBy: string;
  startsInDays?: number;
  endsInDays: number;
  /** By the admin, in this order. */
  decisions?: DecideExemptionRequest[];
}

const load = (name: string) =>
  parse(
    readFileSync(resolvePackagePath('dev-backend', 'examples', name), 'utf8'),
  );

export const loadSeedPolicies = (): SeedPolicy[] =>
  load('security-policies.yaml');

export const loadSeedFrameworks = (): SeedFramework[] =>
  load('security-frameworks.yaml');

export const loadSeedScans = (): SeedScan[] => load('security-scans.yaml');

export const loadSeedExemptions = (): SeedExemption[] =>
  load('security-exemptions.yaml');

/** The request for an exemption, as if it was made at `now`. */
export function toExemptionRequest(
  exemption: SeedExemption,
  now = Date.now(),
): RequestExemptionRequest {
  const { requestedBy, startsInDays, endsInDays, decisions, ...request } =
    exemption;
  const inDays = (days: number) => new Date(now + days * DAY_MS).toISOString();
  return {
    ...request,
    ...(startsInDays !== undefined && { startsAt: inDays(startsInDays) }),
    endsAt: inDays(endsInDays),
  };
}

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
