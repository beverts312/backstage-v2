import { useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Cell,
  Column,
  Link,
  Row,
  Skeleton,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  MediaWorkflowRunEntry,
  MediaWorkflowRunList,
} from '@beverts312/backstage-plugin-media-common';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { formatDuration } from '../format';
import { temporalRunRouteRef } from '../routes';
import { messageOf } from './EditAsset/useSave';

const POLL_MS = 5_000;

const COLUMNS = [
  { id: 'asset', label: 'Asset' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'status', label: 'Status' },
  { id: 'started', label: 'Started' },
  { id: 'duration', label: 'Duration' },
  { id: 'startedBy', label: 'Started by' },
];

const STATES = {
  waiting: { label: 'Waiting for a worker', color: 'warning' },
  running: { label: 'Running', color: 'info' },
  done: { label: 'Done', color: 'success' },
  failed: { label: 'Failed', color: 'danger' },
} as const;

const isActive = ({ state }: MediaWorkflowRunEntry) =>
  state === 'waiting' || state === 'running';

const formatTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const durationOf = ({ startedAt, finishedAt }: MediaWorkflowRunEntry) =>
  finishedAt
    ? formatDuration((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000)
    : '—';

/**
 * Loads runs, and again for as long as one of them isn't done.
 *
 * @param getRuns - Has to stay the same for as long as it gets the same runs.
 */
export function useRuns(getRuns: () => Promise<MediaWorkflowRunList>) {
  const [list, setList] = useState<MediaWorkflowRunList>();
  const [error, setError] = useState<Error>();
  const [isLoading, setIsLoading] = useState(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;
    const isLatest = () => call === latest.current;
    setIsLoading(true);
    try {
      const loaded = await getRuns();
      if (isLatest()) {
        setList(loaded);
        setError(undefined);
      }
    } catch (problem) {
      if (isLatest()) {
        setError(problem as Error);
      }
    } finally {
      if (isLatest()) {
        setIsLoading(false);
      }
    }
  }, [getRuns]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    load();
    return ignorePending;
  }, [load, ignorePending]);

  const hasActive = Boolean(list?.runs.some(isActive));
  useEffect(() => {
    if (!hasActive || isLoading) {
      return undefined;
    }
    const timer = setTimeout(load, POLL_MS);
    return () => clearTimeout(timer);
  }, [hasActive, isLoading, load]);

  return { list, error, isLoading, load };
}

function RunsTable(props: {
  runs: MediaWorkflowRunEntry[];
  hideAsset?: boolean;
}) {
  const { runs, hideAsset } = props;
  const columns = hideAsset ? COLUMNS.slice(1) : COLUMNS;
  const temporalLink = useRouteRef(temporalRunRouteRef);
  return (
    <div style={{ overflowX: 'auto' }}>
      {/* Scrolls sideways on a phone. */}
      <TableRoot style={{ minWidth: 860 }} aria-label="Workflow runs">
        <TableHeader columns={columns}>
          {({ id, label }) => (
            <Column id={id} isRowHeader={id === columns[0].id}>
              {label}
            </Column>
          )}
        </TableHeader>
        <TableBody>
          {runs.map(run => {
            const { asset, assetTitle, id, reason, state, temporal } = run;
            const { label, color } = STATES[state];
            const href = temporal && temporalLink?.(temporal);
            return (
              <Row
                key={id}
                id={id}
                textValue={hideAsset ? run.workflowTitle : assetTitle ?? asset}
              >
                {!hideAsset && (
                  <Cell>
                    <EntityRefLink
                      entityRef={asset}
                      title={assetTitle}
                      hideIcon
                    />
                  </Cell>
                )}
                <Cell>
                  {href ? (
                    <Link href={href}>{run.workflowTitle}</Link>
                  ) : (
                    <Text>{run.workflowTitle}</Text>
                  )}
                </Cell>
                <Cell>
                  <Text color={color}>{label}</Text>
                  {reason && (
                    <Text as="p" variant="body-small" color="secondary">
                      {reason}
                    </Text>
                  )}
                </Cell>
                <Cell>
                  <Text>{formatTime(run.startedAt)}</Text>
                </Cell>
                <Cell>
                  <Text>{durationOf(run)}</Text>
                </Cell>
                <Cell>
                  <EntityRefLink entityRef={run.startedBy} hideIcon />
                </Cell>
              </Row>
            );
          })}
        </TableBody>
      </TableRoot>
    </div>
  );
}

/** Runs in a table, or why there are none. */
export function WorkflowRuns(props: {
  list?: MediaWorkflowRunList;
  error?: Error;
  /** What to say if there are none. */
  none: string;
  /** For when all are for the same asset. */
  hideAsset?: boolean;
  /** Shown below if there are older ones. */
  more: ReactNode;
}) {
  const { list, error, none, hideAsset, more } = props;
  const isEmpty =
    list && !list.runs.length && !list.isOff && !list.isUnavailable;
  return (
    <>
      {error && (
        <Alert
          status="danger"
          role="alert"
          title="The workflow runs can't be loaded right now"
          description={messageOf(error)}
        />
      )}
      {list?.isUnavailable && (
        <Alert
          status="warning"
          role="alert"
          title="Temporal can't be reached right now"
          description="Some runs may be missing until it is back."
        />
      )}
      {list?.isOff && (
        <Alert
          status="info"
          title="Workflows aren't set up"
          description="They need a cluster in temporal.connections of the app config."
        />
      )}
      {!list && !error && (
        <div role="status" aria-label="Loading">
          <Skeleton style={{ width: '100%', height: 160 }} />
        </div>
      )}
      {isEmpty && <Text as="p">{none}</Text>}
      {list && list.runs.length > 0 && (
        <RunsTable runs={list.runs} hideAsset={hideAsset} />
      )}
      {list?.hasMore && more}
    </>
  );
}
