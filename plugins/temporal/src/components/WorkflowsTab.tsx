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
import { TemporalWorkflowRun } from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { temporalApiRef } from '../api';
import { useLoad } from '../useLoad';
import { useRunLink } from '../useLinks';
import { durationOf, formatTime } from './format';
import { LoadError } from './LoadError';
import { useNamespace } from './NamespacePage';
import { PageButtons } from './PageButtons';
import { filterFromParams, filterToParams } from './runFilter';
import { RunFilterForm } from './RunFilterForm';
import { RunStatus } from './RunStatus';

// Scrolls sideways where there is no room, such as on a phone.
const columnsWith = (
  linkTo: (run: TemporalWorkflowRun) => string | undefined,
): ColumnConfig<TemporalWorkflowRun & { id: string }>[] => [
  {
    id: 'status',
    label: 'Status',
    minWidth: 150,
    cell: ({ status }) => (
      <Cell>
        <RunStatus status={status} />
      </Cell>
    ),
  },
  {
    id: 'workflow',
    label: 'Workflow ID',
    defaultWidth: '2fr',
    minWidth: 220,
    isRowHeader: true,
    cell: run => <CellText title={run.workflowId} href={linkTo(run)} />,
  },
  {
    id: 'type',
    label: 'Type',
    minWidth: 150,
    cell: ({ workflowType }) => <CellText title={workflowType} />,
  },
  {
    id: 'taskQueue',
    label: 'Task queue',
    minWidth: 170,
    cell: ({ taskQueue }) => <CellText title={taskQueue ?? ''} />,
  },
  {
    id: 'started',
    label: 'Started',
    minWidth: 220,
    cell: ({ startTime }) => <CellText title={formatTime(startTime)} />,
  },
  {
    id: 'duration',
    label: 'Duration',
    minWidth: 110,
    cell: run => <CellText title={durationOf(run)} />,
  },
];

/** Workflow runs in a namespace. The filter and page are in the URL. */
export function WorkflowsTab() {
  const { name: namespace } = useNamespace();
  const temporalApi = useApi(temporalApiRef);
  const runLink = useRunLink();
  const [params, setParams] = useAppSearchParams();

  const cursor = params.get('cursor');
  const filter = filterFromParams(params);
  /** Also what tells filters apart. */
  const filterParams = filterToParams(filter).toString();
  const load = useCallback(
    () =>
      temporalApi.listWorkflowRuns(namespace, {
        ...filterFromParams(new URLSearchParams(filterParams)),
        ...(cursor && { cursor }),
      }),
    [temporalApi, namespace, filterParams, cursor],
  );
  const { value, error, isLoading, reload } = useLoad(load);

  let empty = 'There are no workflow runs in this namespace.';
  if (cursor) {
    empty = 'There are no more workflow runs.';
  } else if (filterParams) {
    empty = 'No workflow run matches the filters.';
  }

  return (
    <Flex direction="column" gap="4">
      <RunFilterForm
        // Follows the URL, such as after going back.
        key={filterParams}
        filter={filter}
        onApply={next => {
          const target = filterToParams(next);
          if (target.toString() === filterParams && !cursor) {
            reload();
          } else {
            setParams(target);
          }
        }}
      />
      <Flex justify="between" align="center" gap="3">
        <Text as="h3" variant="title-x-small">
          Workflow runs
        </Text>
        <Button variant="secondary" onPress={reload} isPending={isLoading}>
          Refresh
        </Button>
      </Flex>
      {error ? (
        <LoadError error={error} what="workflow runs" />
      ) : (
        <Table
          columnConfig={columnsWith(run => runLink(namespace, run))}
          data={value?.items.map(run => ({
            ...run,
            id: `${run.workflowId}/${run.runId}`,
          }))}
          isPending={isLoading}
          isStale={isLoading && !!value}
          pagination={{ type: 'none' }}
          emptyState={
            <Text color="secondary" role="status">
              {empty}
            </Text>
          }
        />
      )}
      <PageButtons nextCursor={value?.nextCursor} isLoading={isLoading} />
    </Flex>
  );
}
