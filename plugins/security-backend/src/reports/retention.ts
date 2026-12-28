import { LoggerService } from '@backstage/backend-plugin-api';
import { Config, readDurationFromConfig } from '@backstage/config';
import { durationToMilliseconds } from '@backstage/types';
import { ReportStore } from '../database/ReportStore';

/** How long to keep what is only of interest for a while. */
export interface RetentionConfig {
  reportsMs: number;
  resolvedFindingsMs: number;
}

/** Reads `security.retention`. */
export function readRetentionConfig(config: Config): RetentionConfig {
  const read = (key: string, days: number) =>
    durationToMilliseconds(
      config.has(key) ? readDurationFromConfig(config, { key }) : { days },
    );
  return {
    reportsMs: read('security.retention.reports', 90),
    resolvedFindingsMs: read('security.retention.resolvedFindings', 365),
  };
}

/** Deletes what is older than the config says. */
export async function applyRetention(options: {
  config: RetentionConfig;
  logger: LoggerService;
  reports: ReportStore;
}): Promise<void> {
  const { config, logger, reports } = options;
  const deleted = await reports.deleteOld({
    reportsBefore: new Date(Date.now() - config.reportsMs),
    resolvedBefore: new Date(Date.now() - config.resolvedFindingsMs),
  });
  logger.info(
    `Deleted ${deleted.reports} old reports and ${deleted.findings} findings that were resolved long ago`,
  );
}
