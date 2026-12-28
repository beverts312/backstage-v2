import {
  useApi,
  useAppLocation,
  useAppSearchParams,
} from '@backstage/frontend-plugin-api';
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
import { formatDuration, formatTime, STATUSES } from './format';
import { LoadError } from './LoadError';
import { useNamespace } from './NamespacePage';
import { filterFromParams, filterToParams } from './runFilter';
import { RunFilterForm } from './RunFilterForm';

function durationOf({ startTime, closeTime }: TemporalWorkflowRun) {
  return startTime && closeTime
    ? formatDuration((Date.parse(closeTime) - Date.parse(startTime)) / 1000)
    : '';
}

// Scrolls sideways where there is no room, such as on a phone.
const COLUMNS: ColumnConfig<TemporalWorkflowRun & { id: string }>[] = [
  {
    id: 'status',
    label: 'Status',
    minWidth: 150,
    cell: ({ status }) => (
      <Cell>
        <Text color={STATUSES[status].color}>{STATUSES[status].label}</Text>
      </Cell>
    ),
  },
  {
    id: 'workflow',
    label: 'Workflow ID',
    defaultWidth: '2fr',
    minWidth: 220,
    isRowHeader: true,
    cell: ({ workflowId }) => <CellText title={workflowId} />,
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

/** The cursors of the pages before this one. Shared links don't have it. */
interface PageState {
  previous?: Array<string | null>;
}

/** Workflow runs in a namespace. The filter and page are in the URL. */
export function WorkflowsTab() {
  const { name: namespace } = useNamespace();
  const temporalApi = useApi(temporalApiRef);
  const [params, setParams] = useAppSearchParams();
  const previous = (useAppLocation().state as PageState | null)?.previous ?? [];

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

  const goTo = (next: string | null, state: PageState = {}) => {
    const target = new URLSearchParams(filterParams);
    if (next) {
      target.set('cursor', next);
    }
    setParams(target, { state });
  };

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
          columnConfig={COLUMNS}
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
      {(cursor || value?.nextCursor) && (
        <Flex gap="2" justify="end">
          <Button
            variant="tertiary"
            isDisabled={!cursor}
            onPress={() => goTo(null)}
          >
            First page
          </Button>
          <Button
            variant="secondary"
            isDisabled={!previous.length}
            onPress={() =>
              goTo(previous[previous.length - 1], {
                previous: previous.slice(0, -1),
              })
            }
          >
            Previous page
          </Button>
          <Button
            variant="secondary"
            // Until then, it is the next page of what was there before.
            isDisabled={isLoading || !value?.nextCursor}
            onPress={() =>
              goTo(value!.nextCursor!, { previous: [...previous, cursor] })
            }
          >
            Next page
          </Button>
        </Flex>
      )}
    </Flex>
  );
}
