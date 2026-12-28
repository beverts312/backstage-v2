import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Cell,
  CellText,
  ColumnConfig,
  Flex,
  Link,
  Table,
  Text,
} from '@backstage/ui';
import {
  TemporalOverlapPolicy,
  TemporalScheduleDetail,
  TemporalScheduleRun,
  temporalWorkflowPayloadReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { temporalApiRef } from '../api';
import { schedulesRouteRef, workflowsRouteRef } from '../routes';
import { useRunLink, useScheduleLink } from '../useLinks';
import { useLoad } from '../useLoad';
import { DetailPage } from './DetailPage';
import { formatDuration, formatTime } from './format';
import { InfoCard, Rows } from './parts';
import { PayloadList, PayloadMemo, Payloads } from './Payloads';
import { filterToParams } from './runFilter';
import { RunStatus } from './RunStatus';
import { ScheduleActions } from './ScheduleActions';
import { ScheduleState } from './ScheduleState';
import { formatCalendar, formatSpec } from './spec';

/** What it does when a run is still active. */
const OVERLAP: Record<TemporalOverlapPolicy, string> = {
  skip: 'Skip the new run',
  'buffer-one': 'Start one after it',
  'buffer-all': 'Start them after it, one by one',
  'cancel-other': 'Cancel it and start the new run',
  'terminate-other': 'Terminate it and start the new run',
  'allow-all': 'Run both',
};

const lines = (texts: string[]) =>
  texts.length > 0 && texts.map((text, index) => <div key={index}>{text}</div>);

const columnsWith = (
  linkTo: (run: TemporalScheduleRun) => string | undefined,
): ColumnConfig<TemporalScheduleRun & { id: string }>[] => [
  {
    id: 'status',
    label: 'Status',
    minWidth: 150,
    cell: ({ status }) => (
      <Cell>{status && <RunStatus status={status} />}</Cell>
    ),
  },
  {
    id: 'workflow',
    label: 'Workflow ID',
    defaultWidth: '2fr',
    minWidth: 220,
    isRowHeader: true,
    cell: run => <CellText title={run.workflowId ?? ''} href={linkTo(run)} />,
  },
  {
    id: 'started',
    label: 'Started',
    minWidth: 220,
    cell: ({ startTime }) => <CellText title={formatTime(startTime)} />,
  },
];

function RecentRuns(props: {
  namespace: string;
  schedule: TemporalScheduleDetail;
}) {
  const { namespace, schedule } = props;
  const runLink = useRunLink();
  const workflowsLink = useRouteRef(workflowsRouteRef);
  const { scheduleId, recentRuns } = schedule;
  return (
    <InfoCard title="Recent runs">
      <Flex direction="column" gap="3">
        <Table
          columnConfig={columnsWith(({ workflowId, runId }) =>
            workflowId && runId
              ? runLink(namespace, { workflowId, runId })
              : undefined,
          )}
          data={recentRuns.map((run, index) => ({
            ...run,
            id: run.runId ?? String(index),
          }))}
          pagination={{ type: 'none' }}
          emptyState={<Text color="secondary">None yet</Text>}
        />
        <Link
          href={`${workflowsLink?.({ namespace }) ?? ''}?${filterToParams({
            scheduleId,
          })}`}
        >
          All runs of this schedule
        </Link>
      </Flex>
    </InfoCard>
  );
}

function SchedulePayloads(props: { namespace: string; scheduleId: string }) {
  const { namespace, scheduleId } = props;
  const temporalApi = useApi(temporalApiRef);
  const load = useCallback(
    () => temporalApi.getSchedulePayloads(namespace, scheduleId),
    [temporalApi, namespace, scheduleId],
  );
  return (
    <Payloads
      load={load}
      what="the input"
      sections={[
        ['Input', ({ input }) => <PayloadList payloads={input} />],
        ['Memo', ({ memo }) => <PayloadMemo memo={memo} />],
      ]}
    />
  );
}

function Details(props: {
  namespace: string;
  schedule: TemporalScheduleDetail;
}) {
  const { namespace, schedule } = props;
  const { spec, remainingRuns } = schedule;
  const runLink = useRunLink();
  const { allowed: canReadPayloads } = usePermission({
    permission: temporalWorkflowPayloadReadPermission,
  });
  return (
    <>
      <InfoCard title="Overview">
        <Rows
          rows={[
            ['State', <ScheduleState paused={schedule.paused} />],
            ['Note', schedule.note],
            ['Workflow type', schedule.workflowType],
            ['Task queue', schedule.taskQueue],
            ['Schedule ID', schedule.scheduleId],
            ['Runs', lines(formatSpec(spec)) || 'Only by hand'],
            ['Except', lines(spec.excluded.map(formatCalendar))],
            ['From', formatTime(spec.startTime)],
            ['Until', formatTime(spec.endTime)],
            [
              'Random delay',
              spec.jitterSeconds &&
                `Up to ${formatDuration(spec.jitterSeconds)}`,
            ],
            ['If a run is active', OVERLAP[schedule.overlapPolicy]],
            [
              'If a run fails',
              schedule.pauseOnFailure && 'The schedule is paused',
            ],
            ['Runs so far', String(schedule.runCount)],
            [
              'Runs left',
              remainingRuns === undefined ? undefined : String(remainingRuns),
            ],
            [
              'Active now',
              schedule.activeRuns.length > 0 &&
                schedule.activeRuns.map(run => (
                  <div key={run.runId}>
                    <Link href={runLink(namespace, run)}>{run.workflowId}</Link>
                  </div>
                )),
            ],
            [
              'Next runs',
              !schedule.paused &&
                remainingRuns !== 0 &&
                lines(schedule.nextRunTimes.slice(0, 5).map(formatTime)),
            ],
            ['Created', formatTime(schedule.createTime)],
            ['Changed', formatTime(schedule.updateTime)],
          ]}
        />
      </InfoCard>
      <RecentRuns namespace={namespace} schedule={schedule} />
      {canReadPayloads && (
        <SchedulePayloads
          namespace={namespace}
          scheduleId={schedule.scheduleId}
        />
      )}
    </>
  );
}

function Schedule(props: { namespace: string; scheduleId: string }) {
  const { namespace, scheduleId } = props;
  const temporalApi = useApi(temporalApiRef);
  const schedulesLink = useRouteRef(schedulesRouteRef);
  const scheduleLink = useScheduleLink();
  const load = useCallback(
    () => temporalApi.getSchedule(namespace, scheduleId),
    [temporalApi, namespace, scheduleId],
  );
  const loaded = useLoad(load);
  return (
    <DetailPage
      title={scheduleId}
      href={scheduleLink(namespace, scheduleId)}
      namespace={namespace}
      listHref={schedulesLink?.({ namespace }) ?? ''}
      loaded={loaded}
      what="this schedule"
      notFound="This schedule is not in Temporal. It may have been deleted."
      actions={schedule => (
        <ScheduleActions
          namespace={namespace}
          schedule={schedule}
          onDone={loaded.reload}
        />
      )}
    >
      {schedule => <Details namespace={namespace} schedule={schedule} />}
    </DetailPage>
  );
}

/** One schedule. */
export function SchedulePage() {
  const { namespace = '', scheduleId = '' } = useParams();
  return (
    <Schedule
      // Starts over for another one.
      key={JSON.stringify([namespace, scheduleId])}
      namespace={namespace}
      scheduleId={scheduleId}
    />
  );
}
