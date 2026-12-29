import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useAsyncEntity,
  useEntity,
} from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Text } from '@backstage/ui';
import {
  MediaWorkflowInfo,
  MediaWorkflowList,
  MediaWorkflowRun,
} from '@beverts312/backstage-plugin-media-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mediaApiRef } from '../api';
import { messageOf, waitUntil } from './EditAsset/useSave';
import { TitledCard } from './Fields';

const POLL_MS = 3_000;

const isActive = (run?: MediaWorkflowRun) =>
  run?.state === 'waiting' || run?.state === 'running';

const formatTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function describeRun(run: MediaWorkflowRun): string {
  const { state, startedAt, finishedAt = startedAt, reason } = run;
  switch (state) {
    case 'waiting':
      return 'Waiting for a worker…';
    case 'running':
      return `Running since ${formatTime(startedAt)}…`;
    case 'done':
      return `Done ${formatTime(finishedAt)}`;
    default:
      return `Failed ${formatTime(finishedAt)}. ${reason ?? ''}`.trim();
  }
}

/**
 * Entity page card with the workflows that the user may run on a media asset, and how the
 * last run of each went. It shows nothing if there are none.
 *
 * @public
 */
export function MediaWorkflowsCard() {
  const { entity } = useEntity();
  // Another asset starts anew.
  return <Workflows key={stringifyEntityRef(entity)} />;
}

function Workflows() {
  const { entity } = useEntity();
  const { refresh } = useAsyncEntity();
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const { namespace, name, etag } = entity.metadata;
  const [list, setList] = useState<MediaWorkflowList>();
  const [starting, setStarting] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const loaded = await mediaApi.getWorkflows({ namespace, name });
      return loaded;
    } catch {
      return undefined; // It is an extra, so the page works without it.
    }
  }, [mediaApi, namespace, name]);

  /** Shows what a workflow changed, as soon as the catalog has it. */
  const showChange = useCallback(async () => {
    const ref = stringifyEntityRef(entity);
    const isThere = await waitUntil(
      async () =>
        (await catalogApi.getEntityByRef(ref))?.metadata.etag !== etag,
      () => isGone.current,
    );
    if (isThere && !isGone.current) {
      refresh?.();
    }
  }, [catalogApi, entity, etag, refresh]);

  // Also after a change to the asset, as other workflows may be for it then.
  useEffect(() => {
    let isCurrent = true;
    load().then(loaded => isCurrent && loaded && setList(loaded));
    return () => {
      isCurrent = false;
    };
  }, [load, etag]);

  useEffect(() => {
    if (!list?.workflows.some(({ run }) => isActive(run))) {
      return undefined;
    }
    let isCurrent = true;
    const timer = setTimeout(async () => {
      const loaded = await load();
      if (!isCurrent) {
        return;
      }
      // A new object also after a failure, so that it goes on asking.
      setList(loaded ?? { ...list });
      const hasFinished = loaded?.workflows.some(
        ({ id, run }) =>
          run?.state === 'done' &&
          isActive(list.workflows.find(old => old.id === id)?.run),
      );
      if (hasFinished) {
        showChange();
      }
    }, POLL_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [list, load, showChange]);

  if (!list?.workflows.length) {
    return null;
  }

  const start = async ({ id, title }: MediaWorkflowInfo) => {
    setStarting(id);
    setProblem(undefined);
    try {
      const started = await mediaApi.startWorkflow({ namespace, name }, id);
      setList(
        now =>
          now && {
            ...now,
            workflows: now.workflows.map(old =>
              old.id === id ? started : old,
            ),
          },
      );
    } catch (error) {
      setProblem(`${title}: ${messageOf(error as Error)}`);
    } finally {
      setStarting(undefined);
    }
  };

  return (
    <TitledCard title="Workflows">
      <Flex direction="column" gap="4">
        {list.isUnavailable && (
          <Alert
            status="warning"
            title="Temporal can't be reached right now"
            description="Workflows can't start until it is back."
          />
        )}
        {problem && (
          <div role="alert">
            <Alert status="danger" title={problem} />
          </div>
        )}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {list.workflows.map((workflow, index) => {
            const { id, title, description, run } = workflow;
            return (
              <li
                key={id}
                style={{
                  padding: 'var(--bui-space-3) 0',
                  borderTop: index
                    ? '1px solid var(--bui-border-1)'
                    : undefined,
                }}
              >
                <Flex justify="between" align="center" gap="4">
                  <Flex direction="column" gap="0.5" style={{ minWidth: 0 }}>
                    <Text weight="bold">{title}</Text>
                    {description && (
                      <Text variant="body-small" color="secondary">
                        {description}
                      </Text>
                    )}
                    <div role="status" style={{ overflowWrap: 'anywhere' }}>
                      {run && (
                        <Text
                          variant="body-small"
                          color={
                            run.state === 'failed' ? 'danger' : 'secondary'
                          }
                        >
                          {describeRun(run)}
                        </Text>
                      )}
                    </div>
                  </Flex>
                  <Button
                    size="small"
                    variant="secondary"
                    aria-label={`Run ${title}`}
                    onPress={() => start(workflow)}
                    isDisabled={
                      isActive(run) ||
                      starting !== undefined ||
                      list.isUnavailable
                    }
                  >
                    {run && !isActive(run) ? 'Run again' : 'Run'}
                  </Button>
                </Flex>
              </li>
            );
          })}
        </ul>
      </Flex>
    </TitledCard>
  );
}
