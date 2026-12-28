import { useApi, useAppSearchParams } from '@backstage/frontend-plugin-api';
import {
  Button,
  Cell,
  CellText,
  ColumnConfig,
  Flex,
  Table,
  Text,
} from '@backstage/ui';
import { TemporalSchedule } from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { temporalApiRef } from '../api';
import { useScheduleLink } from '../useLinks';
import { useLoad } from '../useLoad';
import { formatTime, rowId, STATUSES } from './format';
import { LoadError } from './LoadError';
import { useNamespace } from './NamespacePage';
import { PageButtons } from './PageButtons';
import { ScheduleState } from './ScheduleState';
import { formatSpec } from './spec';

function Times({ schedule }: { schedule: TemporalSchedule }) {
  const [first = 'Only by hand', ...more] = formatSpec(schedule.spec);
  return (
    <CellText
      title={first}
      description={more.length ? `and ${more.length} more` : undefined}
    />
  );
}

function LastRun({ schedule }: { schedule: TemporalSchedule }) {
  const [last] = schedule.recentRuns;
  return (
    <CellText
      title={formatTime(last?.startTime)}
      description={last?.status && STATUSES[last.status].label}
    />
  );
}

// Scrolls sideways where there is no room, such as on a phone.
const columnsWith = (
  linkTo: (schedule: TemporalSchedule) => string,
): ColumnConfig<TemporalSchedule & { id: string }>[] => [
  {
    id: 'schedule',
    label: 'Schedule',
    minWidth: 170,
    isRowHeader: true,
    cell: schedule => (
      <CellText title={schedule.scheduleId} href={linkTo(schedule)} />
    ),
  },
  {
    id: 'type',
    label: 'Workflow',
    minWidth: 110,
    cell: ({ workflowType }) => <CellText title={workflowType ?? ''} />,
  },
  {
    id: 'times',
    label: 'Runs',
    minWidth: 210,
    cell: schedule => <Times schedule={schedule} />,
  },
  {
    id: 'state',
    label: 'State',
    minWidth: 80,
    cell: ({ paused }) => (
      <Cell>
        <ScheduleState paused={paused} />
      </Cell>
    ),
  },
  {
    id: 'last',
    label: 'Last run',
    minWidth: 215,
    cell: schedule => <LastRun schedule={schedule} />,
  },
  {
    id: 'next',
    label: 'Next run',
    minWidth: 215,
    cell: ({ paused, nextRunTimes }) => (
      <CellText title={paused ? '' : formatTime(nextRunTimes[0])} />
    ),
  },
];

/** The schedules in a namespace. The page is in the URL. */
export function SchedulesTab() {
  const { name: namespace } = useNamespace();
  const temporalApi = useApi(temporalApiRef);
  const scheduleLink = useScheduleLink();
  const cursor = useAppSearchParams()[0].get('cursor');
  const load = useCallback(
    () => temporalApi.listSchedules(namespace, { ...(cursor && { cursor }) }),
    [temporalApi, namespace, cursor],
  );
  const { value, error, isLoading, reload } = useLoad(load);

  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="center" gap="3">
        <Text as="h3" variant="title-x-small">
          Schedules
        </Text>
        <Button variant="secondary" onPress={reload} isPending={isLoading}>
          Refresh
        </Button>
      </Flex>
      {error ? (
        <LoadError error={error} what="schedules" />
      ) : (
        <Table
          columnConfig={columnsWith(({ scheduleId }) =>
            scheduleLink(namespace, scheduleId),
          )}
          data={value?.items.map(schedule => ({
            ...schedule,
            id: rowId(schedule.scheduleId),
          }))}
          isPending={isLoading}
          isStale={isLoading && !!value}
          pagination={{ type: 'none' }}
          emptyState={
            <Text color="secondary" role="status">
              {cursor
                ? 'There are no more schedules.'
                : 'There are no schedules in this namespace.'}
            </Text>
          }
        />
      )}
      <PageButtons nextCursor={value?.nextCursor} isLoading={isLoading} />
    </Flex>
  );
}
