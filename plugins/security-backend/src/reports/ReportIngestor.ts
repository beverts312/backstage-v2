import {
  BackstageCredentials,
  BackstageServicePrincipal,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  NotRecordedPolicy,
  policyAcceptsResults,
  ReportReceipt,
  reportSchema,
} from '@beverts312/backstage-plugin-security-common';
import { z } from 'zod';
import { TargetResolver } from '../catalog/TargetResolver';
import { PolicyStore } from '../database/PolicyStore';
import { ReportStore } from '../database/ReportStore';
import { PolicyResultInput } from './findings';

/** How far a scanner's clock may be ahead of this one. */
const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

/** Takes reports, and matches them to entities and policies. */
export class ReportIngestor {
  constructor(
    private readonly options: {
      policies: PolicyStore;
      reports: ReportStore;
      targets: TargetResolver;
    },
  ) {}

  async ingest(
    report: z.output<typeof reportSchema>,
    credentials: BackstageCredentials<BackstageServicePrincipal>,
  ): Promise<ReportReceipt> {
    // It would make every report until then look outdated.
    if (report.completedAt.getTime() > Date.now() + MAX_CLOCK_SKEW_MS) {
      throw new InputError(
        `Invalid request: completedAt is in the future: ${report.completedAt.toISOString()}`,
      );
    }
    const { policies, reports, targets } = this.options;
    const source = credentials.principal.subject;
    const entityRef = await targets.resolve(report.target, { credentials });

    const known = await policies.resolveIds(report.policies.map(p => p.id));
    const results: PolicyResultInput[] = [];
    const notRecorded = new Map<string, NotRecordedPolicy>();
    for (const { id, ...result } of report.policies) {
      const policy = known.get(id);
      if (!policy) {
        notRecorded.set(id, { id, reason: 'unknown-policy' });
      } else if (!policyAcceptsResults(policy.state)) {
        notRecorded.set(id, { id, reason: 'retired-policy' });
      } else {
        results.push({ policyId: policy.policyId, ...result });
      }
    }

    const recorded = await reports.record({
      entityRef,
      source,
      scope: report.scope,
      status: report.status,
      error: report.error,
      completedAt: report.completedAt,
      commit: report.commit,
      results,
      vulnerabilities: report.vulnerabilities,
    });
    return {
      ...recorded,
      entityRef,
      source,
      notRecorded: [...notRecorded.values()],
    };
  }
}
