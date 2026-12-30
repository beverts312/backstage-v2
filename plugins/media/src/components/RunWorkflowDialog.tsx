import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Radio,
  RadioGroup,
  Skeleton,
  Text,
} from '@backstage/ui';
import { MediaWorkflowList } from '@beverts312/backstage-plugin-media-common';
import { useEffect, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../api';
import { workflowRunsRouteRef } from '../routes';
import { messageOf } from './EditAsset/useSave';

/** How many assets to ask about at a time, as each asks Temporal too. */
const PARALLEL = 4;

const count = (n: number) => `${n} ${n === 1 ? 'asset' : 'assets'}`;

const titleOf = ({ metadata }: Entity) => metadata.title ?? metadata.name;

interface Choice {
  id: string;
  title: string;
  description?: string;
  /** The assets that it can start for. */
  ready: Entity[];
  /** How many it is running for already. */
  active: number;
}

/** The workflows that can run on any of the assets, and on which. */
function useChoices(assets: Entity[]) {
  const mediaApi = useApi(mediaApiRef);
  return useAsync(async () => {
    const lists: Array<MediaWorkflowList | undefined> = [];
    const queue = [...assets.entries()];
    let error: Error | undefined;
    await Promise.all(
      Array.from({ length: PARALLEL }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const [index, { metadata }] = next;
          try {
            lists[index] = await mediaApi.getWorkflows(metadata);
          } catch (e) {
            error = e as Error;
          }
        }
      }),
    );
    if (error && !lists.some(Boolean)) {
      throw error;
    }
    const choices = new Map<string, Choice>();
    assets.forEach((asset, index) => {
      for (const workflow of lists[index]?.workflows ?? []) {
        const { id, title, description, run } = workflow;
        const choice = choices.get(id) ?? {
          ...{ id, title, description },
          ...{ ready: [], active: 0 },
        };
        choices.set(id, choice);
        if (run?.state === 'waiting' || run?.state === 'running') {
          choice.active++;
        } else {
          choice.ready.push(asset);
        }
      }
    });
    return {
      choices: [...choices.values()],
      isUnavailable: lists.some(list => list?.isUnavailable),
      /** How many it couldn't ask about. */
      unknown: assets.filter((_, index) => !lists[index]).length,
    };
  }, [mediaApi, assets]);
}

function describeChoice(choice: Choice, total: number): string {
  const { active, description, ready } = choice;
  return [
    description,
    ready.length === total
      ? `For all ${count(total)}.`
      : `For ${ready.length} of ${count(total)}.`,
    active > 0 && `Already running for ${active}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** What became of the assets. */
function Outcome(props: {
  title: string;
  started: number;
  failed: Array<{ asset: Entity; message: string }>;
  /** How many weren't tried, as someone stopped it. */
  skipped: number;
}) {
  const { title, started, failed, skipped } = props;
  const runsLink = useRouteRef(workflowRunsRouteRef)?.();
  return (
    <Flex direction="column" gap="3">
      {started > 0 && (
        <>
          <Alert
            status="success"
            icon
            role="status"
            title={`Started ${title} for ${count(started)}`}
          />
          {runsLink && <Link href={runsLink}>See how the runs go</Link>}
        </>
      )}
      {failed.length > 0 && (
        <>
          <Alert
            status="danger"
            icon
            role="alert"
            title={`Could not start it for ${count(failed.length)}`}
          />
          <ul
            style={{
              margin: 0,
              paddingInlineStart: 20,
              overflowWrap: 'anywhere',
            }}
          >
            {failed.map(({ asset, message }) => (
              <li key={stringifyEntityRef(asset)}>
                <Text>
                  {titleOf(asset)}: {message}
                </Text>
              </li>
            ))}
          </ul>
        </>
      )}
      {skipped > 0 && (
        <Alert status="info" icon title={`Stopped before ${count(skipped)}`} />
      )}
    </Flex>
  );
}

/** Starts a workflow for each of many assets, as a run of its own. */
export function RunWorkflowDialog(props: {
  /** Has to stay the same while this is open. */
  assets: Entity[];
  /** Gets those that it started for. */
  onStarted: (assets: Entity[]) => void;
  onClose: () => void;
}) {
  const { assets, onStarted, onClose } = props;
  const mediaApi = useApi(mediaApiRef);
  const { value, error, loading } = useChoices(assets);
  const [status, setStatus] = useState<'form' | 'running' | 'finished'>('form');
  const [selected, setSelected] = useState<string>();
  const [isStopping, setIsStopping] = useState(false);
  const [started, setStarted] = useState<Entity[]>([]);
  /** What went wrong the last time. */
  const [failed, setFailed] = useState<
    Array<{ asset: Entity; message: string }>
  >([]);
  const shouldStop = useRef(false);
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const choice = value?.choices.find(({ id }) => id === selected);
  const total = choice?.ready.length ?? 0;
  const rest = choice?.ready.filter(asset => !started.includes(asset)) ?? [];

  async function run() {
    if (!choice) {
      return;
    }
    shouldStop.current = false;
    setIsStopping(false);
    setStatus('running');
    const done = [...started];
    const problems: typeof failed = [];
    setFailed(problems);
    // One by one, so that many assets are no burden for the backend.
    for (const asset of rest) {
      if (shouldStop.current || isGone.current) {
        break;
      }
      try {
        await mediaApi.startWorkflow(asset.metadata, choice.id);
        done.push(asset);
      } catch (e) {
        problems.push({ asset, message: messageOf(e as Error) });
      }
      if (!isGone.current) {
        setStarted([...done]);
        setFailed([...problems]);
      }
    }
    if (!isGone.current) {
      setStatus('finished');
      onStarted(done);
    }
  }

  const isRunning = status === 'running';
  const isForm = status === 'form';
  return (
    <Dialog
      isOpen
      // While it runs, it has to be stopped first.
      onOpenChange={isOpen => !isOpen && !isRunning && onClose()}
      width={560}
    >
      <DialogHeader>Run a workflow on {count(assets.length)}</DialogHeader>
      <DialogBody>
        {isForm && loading && (
          <div role="status" aria-label="Loading">
            <Skeleton style={{ width: '100%', height: 120 }} />
          </div>
        )}
        {isForm && error && (
          <Alert
            status="danger"
            icon
            role="alert"
            title="The workflows can't be loaded right now"
            description={messageOf(error)}
          />
        )}
        {isForm && value && (
          <Flex direction="column" gap="4">
            {value.isUnavailable && (
              <Alert
                status="warning"
                icon
                role="alert"
                title="Temporal can't be reached right now"
                description="Workflows can't start until it is back."
              />
            )}
            {value.unknown > 0 && (
              <Alert
                status="warning"
                icon
                title={`Could not find out what can run on ${count(
                  value.unknown,
                )}`}
                description="It won't run on them."
              />
            )}
            {value.choices.length ? (
              <RadioGroup
                label="Workflow"
                description="Each asset gets a run of its own."
                value={selected ?? null}
                onChange={setSelected}
              >
                {value.choices.map(one => (
                  <Radio
                    key={one.id}
                    value={one.id}
                    isDisabled={!one.ready.length}
                  >
                    <Flex direction="column" gap="0.5">
                      <Text>{one.title}</Text>
                      <Text variant="body-small" color="secondary">
                        {describeChoice(one, assets.length)}
                      </Text>
                    </Flex>
                  </Radio>
                ))}
              </RadioGroup>
            ) : (
              <Text>
                There are no workflows that you can run on these assets. You
                have to be able to edit an asset for that.
              </Text>
            )}
          </Flex>
        )}
        {isRunning && (
          <Text role="status">
            {isStopping
              ? 'Stopping after this asset…'
              : `${started.length + failed.length} of ${count(total)} done…`}
          </Text>
        )}
        {status === 'finished' && (
          <Outcome
            title={choice!.title}
            started={started.length}
            failed={failed}
            skipped={rest.length - failed.length}
          />
        )}
      </DialogBody>
      <DialogFooter>
        {isRunning ? (
          <Button
            variant="secondary"
            isDisabled={isStopping}
            onPress={() => {
              shouldStop.current = true;
              setIsStopping(true);
            }}
          >
            Stop
          </Button>
        ) : (
          <Button variant="secondary" onPress={onClose}>
            {isForm ? 'Cancel' : 'Close'}
          </Button>
        )}
        {isForm && (
          <Button
            onPress={run}
            isDisabled={!choice || Boolean(value?.isUnavailable)}
          >
            {choice ? `Run on ${count(total)}` : 'Run'}
          </Button>
        )}
        {status === 'finished' && rest.length > 0 && (
          <Button onPress={run}>Try the rest again</Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
