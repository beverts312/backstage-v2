import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { ReportStore } from '../database/ReportStore';
import { applyRetention, readRetentionConfig } from './retention';

const DAY = 24 * 60 * 60 * 1000;

it('reads security.retention', () => {
  expect(readRetentionConfig(new ConfigReader({}))).toEqual({
    reportsMs: 90 * DAY,
    resolvedFindingsMs: 365 * DAY,
  });
  const retention = { reports: { days: 7 }, resolvedFindings: 'P30D' };
  expect(
    readRetentionConfig(new ConfigReader({ security: { retention } })),
  ).toEqual({ reportsMs: 7 * DAY, resolvedFindingsMs: 30 * DAY });
});

it('deletes what is older than that', async () => {
  const deleteOld = jest.fn(async (_: Record<string, Date>) => ({
    reports: 1,
    findings: 2,
  }));
  await applyRetention({
    config: { reportsMs: DAY, resolvedFindingsMs: 2 * DAY },
    logger: mockServices.logger.mock(),
    reports: { deleteOld } as unknown as ReportStore,
  });
  const [[{ reportsBefore, resolvedBefore }]] = deleteOld.mock.calls;
  expect(reportsBefore.getTime() - resolvedBefore.getTime()).toBeCloseTo(
    DAY,
    -3,
  );
});
