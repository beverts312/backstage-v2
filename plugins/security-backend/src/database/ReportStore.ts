import {
  ReportOutcome,
  ReportStatus,
  ReportSummary,
} from '@beverts312/backstage-plugin-security-common';
import { Knex } from 'knex';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  FindingColumns,
  findingsOf,
  mergePolicyResults,
  PolicyResultInput,
  VulnerabilityInput,
} from '../reports/findings';
import { batches } from './batches';
import { saveVulnerabilities } from './vulnerabilities';

const SCANS = 'security_scans';
const REPORTS = 'security_reports';
const RESULTS = 'security_policy_results';
const FINDINGS = 'security_findings';

/** Rows with many columns, so fewer of them fit in one query. */
const INSERT_SIZE = 100;

const MAX_ATTEMPTS = 5;

/**
 * What PostgreSQL answers if simultaneous reports get in each other's way:
 * serialization_failure and deadlock_detected.
 */
const RETRY_CODES = ['40001', '40P01'];

/** A report about an entity that is in the database. */
export interface ReportInput {
  entityRef: string;
  source: string;
  scope: string;
  status: ReportStatus;
  /** Why the scan failed. */
  error?: string;
  completedAt: Date;
  commit?: string;
  results: PolicyResultInput[];
  vulnerabilities: VulnerabilityInput[];
}

type DbTimestamp = Date | string | number;

interface FindingRow extends FindingColumns {
  id: string;
  identity: string;
  state: 'open' | 'resolved';
}

type Stream = { entity_ref: string; source: string; scope: string };

const isRetryable = (error: unknown) =>
  RETRY_CODES.includes(String((error as { code?: unknown } | null)?.code));

const timeOf = (value: DbTimestamp | null) =>
  value === null ? 0 : new Date(value).getTime();

const retiredPolicies = (tx: Knex.Transaction) =>
  tx('security_policies').where({ state: 'retired' }).select('id');

/** The reports of scans, and what they found. */
export class ReportStore {
  constructor(private readonly knex: Knex) {}

  /**
   * Records a report. If it isn't newer than the last from the same source for
   * the same entity and scope, it changes nothing.
   *
   * What a scan that succeeded leaves out is resolved, with two exceptions:
   * policies that it reports an error for, as it couldn't check them, and
   * retired policies, which stay as they are.
   */
  async record(report: ReportInput): Promise<{
    reportId?: string;
    outcome: ReportOutcome;
    findings: ReportSummary;
  }> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.knex.transaction(tx => this.recordInTx(tx, report));
      } catch (error) {
        if (attempt === MAX_ATTEMPTS || !isRetryable(error)) {
          throw error;
        }
        await sleep(Math.random() * 50 * attempt);
      }
    }
  }

  private async recordInTx(tx: Knex.Transaction, report: ReportInput) {
    const { completedAt, status } = report;
    const stream: Stream = {
      entity_ref: report.entityRef,
      source: report.source,
      scope: report.scope,
    };
    const findings: ReportSummary = {
      opened: 0,
      reopened: 0,
      resolved: 0,
      unchanged: 0,
    };

    // Simultaneous reports of the same scan wait for each other here.
    await tx(SCANS)
      .insert(stream)
      .onConflict(['entity_ref', 'source', 'scope'])
      .ignore();
    const scan: {
      succeeded_at: DbTimestamp | null;
      failed_at: DbTimestamp | null;
    } = await tx(SCANS).where(stream).forUpdate().first();

    // A failure says nothing about what an older, late scan found.
    const last = Math.max(
      timeOf(scan.succeeded_at),
      status === 'failed' ? timeOf(scan.failed_at) : 0,
    );
    if (completedAt.getTime() <= last) {
      const outcome: ReportOutcome =
        completedAt.getTime() === last ? 'repeated' : 'outdated';
      return { outcome, findings };
    }

    const reportId = randomUUID();
    await tx(REPORTS).insert({
      id: reportId,
      ...stream,
      status,
      error: report.error ?? null,
      commit: report.commit ?? null,
      completed_at: completedAt,
      received_at: new Date(),
    });
    const outcome: ReportOutcome = 'recorded';
    if (status === 'failed') {
      await tx(SCANS)
        .where(stream)
        .update({ failed_at: completedAt, error: report.error });
      return { reportId, outcome, findings };
    }

    await tx(SCANS).where(stream).update({ succeeded_at: completedAt });
    await this.replaceResults(
      tx,
      stream,
      mergePolicyResults(report.results),
      completedAt,
    );
    return {
      reportId,
      outcome,
      findings: await this.updateFindings(tx, stream, report),
    };
  }

  private async replaceResults(
    tx: Knex.Transaction,
    stream: Stream,
    results: Map<string, PolicyResultInput>,
    checkedAt: Date,
  ) {
    await tx(RESULTS)
      .where(stream)
      .whereNotIn('policy_id', retiredPolicies(tx))
      .delete();
    for (const batch of batches([...results.values()], INSERT_SIZE)) {
      await tx(RESULTS).insert(
        batch.map(({ policyId, result, message }) => ({
          ...stream,
          policy_id: policyId,
          result,
          message: message || null,
          checked_at: checkedAt,
        })),
      );
    }
  }

  private async updateFindings(
    tx: Knex.Transaction,
    stream: Stream,
    report: ReportInput,
  ): Promise<ReportSummary> {
    const { completedAt } = report;
    const vulnerabilityIds = await saveVulnerabilities(
      tx,
      report.vulnerabilities,
    );
    const found = findingsOf(
      report.results,
      report.vulnerabilities,
      vulnerabilityIds,
    );
    const rows: FindingRow[] = await tx(FINDINGS).where(stream);
    const known = new Map(rows.map(row => [row.identity, row]));

    const added = [...found].filter(([identity]) => !known.has(identity));
    for (const batch of batches(added, INSERT_SIZE)) {
      await tx(FINDINGS).insert(
        batch.map(([identity, columns]) => ({
          id: randomUUID(),
          ...stream,
          identity,
          ...columns,
          state: 'open',
          first_seen_at: completedAt,
          last_seen_at: completedAt,
        })),
      );
    }

    const seen = rows.filter(row => found.has(row.identity));
    for (const row of seen) {
      const columns = found.get(row.identity)!;
      const changed = Object.entries(columns).some(
        ([column, value]) => row[column as keyof FindingColumns] !== value,
      );
      if (changed) {
        await tx(FINDINGS).where({ id: row.id }).update(columns);
      }
    }
    const reopened = seen.filter(row => row.state === 'resolved');
    await updateAll(tx, seen, { last_seen_at: completedAt });
    await updateAll(tx, reopened, {
      state: 'open',
      resolved_at: null,
      reopened_at: completedAt,
    });

    const retired = new Set<string>(
      await tx(FINDINGS)
        .where(stream)
        .whereIn('policy_id', retiredPolicies(tx))
        .distinct()
        .pluck('policy_id'),
    );
    const failedToCheck = new Set(
      report.results.filter(r => r.result === 'error').map(r => r.policyId),
    );
    const open = rows.filter(row => row.state === 'open');
    const resolved = open.filter(
      row =>
        !found.has(row.identity) &&
        !(
          row.policy_id &&
          (retired.has(row.policy_id) || failedToCheck.has(row.policy_id))
        ),
    );
    await updateAll(tx, resolved, {
      state: 'resolved',
      resolved_at: completedAt,
    });

    return {
      opened: added.length,
      reopened: reopened.length,
      resolved: resolved.length,
      unchanged: open.length - resolved.length,
    };
  }

  /** Deletes old reports, and findings that were resolved long ago. */
  async deleteOld(options: {
    reportsBefore: Date;
    resolvedBefore: Date;
  }): Promise<{ reports: number; findings: number }> {
    return {
      reports: await this.knex(REPORTS)
        .where('received_at', '<', options.reportsBefore)
        .delete(),
      findings: await this.knex(FINDINGS)
        .where({ state: 'resolved' })
        .where('resolved_at', '<', options.resolvedBefore)
        .delete(),
    };
  }
}

async function updateAll(
  tx: Knex.Transaction,
  rows: FindingRow[],
  columns: Record<string, unknown>,
) {
  for (const batch of batches(rows.map(row => row.id))) {
    await tx(FINDINGS).whereIn('id', batch).update(columns);
  }
}
