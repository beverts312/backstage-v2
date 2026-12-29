import {
  MEDIA_WORKFLOW_PROBLEM,
  MediaWorkflowInput,
  MediaWorkflowRun,
} from '@beverts312/backstage-plugin-media-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { createHash, randomUUID } from 'crypto';
import { MediaWorkflow } from './config';
import { Run, RunStore } from './RunStore';

/** How long to wait for Temporal. */
const DEADLINE_MS = 10_000;
/** With the time that it waits for a worker. */
const MAX_RUN_HOURS = 48;
/** A worker reads a file in many parts, so Temporal isn't asked for each of them. */
const ACTIVE_CACHE_MS = 10_000;

const isNamed = (error: unknown, name: string) =>
  (error as Error | undefined)?.name === name;

/** Doesn't say which asset it is for, as more people can see it. */
const temporalIdOf = (workflow: MediaWorkflow, assetRef: string) =>
  `media-${workflow.id}-${createHash('sha256')
    .update(assetRef)
    .digest('hex')
    .slice(0, 32)}`;

/** Runs workflows for assets in Temporal. It does no access checks. */
export class MediaWorkflows {
  private readonly active = new Map<string, number>();

  constructor(
    private readonly options: {
      runs: RunStore;
      temporal: TemporalClientService;
    },
  ) {}

  /** How the last run for an asset went, if Temporal remembers one. */
  async getRun(
    workflow: MediaWorkflow,
    assetRef: string,
  ): Promise<MediaWorkflowRun | undefined> {
    const client = await this.options.temporal.getClient(workflow.namespace);
    return client.withDeadline(Date.now() + DEADLINE_MS, async () => {
      const handle = client.workflow.getHandle(
        temporalIdOf(workflow, assetRef),
      );
      let description;
      try {
        description = await handle.describe();
      } catch (error) {
        if (isNamed(error, 'WorkflowNotFoundError')) {
          return undefined;
        }
        throw error;
      }
      const { closeTime, historyLength, startTime, status } = description;
      const startedAt = startTime.toISOString();
      const finishedAt = closeTime?.toISOString();
      if (status.name === 'RUNNING') {
        // Until a worker takes it, there is only that it started and was scheduled.
        const state = historyLength <= 2 ? 'waiting' : 'running';
        return { state, startedAt };
      }
      if (status.name === 'COMPLETED') {
        return { state: 'done', startedAt, finishedAt };
      }
      let reason = 'It was stopped.';
      if (status.name === 'TIMED_OUT') {
        reason = 'It took too long, or there was no worker for it.';
      } else if (status.name === 'FAILED') {
        reason = 'Something went wrong. Temporal says what.';
        try {
          await handle.result();
        } catch (error) {
          // Only what a worker wrote for users. Others can say where the file is.
          for (let e = error as any; e; e = e.cause) {
            if (e.type === MEDIA_WORKFLOW_PROBLEM) {
              reason = e.message;
            }
          }
        }
      }
      return { state: 'failed', startedAt, finishedAt, reason };
    });
  }

  /** Gives undefined if it is running for that asset already. */
  async start(
    workflow: MediaWorkflow,
    assetRef: string,
    user: string,
  ): Promise<Run | undefined> {
    const { runs, temporal } = this.options;
    const { id, namespace, taskQueue, workflowType } = workflow;
    const client = await temporal.getClient(namespace);
    const run: Run = {
      id: randomUUID(),
      assetRef,
      workflow: id,
      namespace,
      temporalId: temporalIdOf(workflow, assetRef),
      startedBy: user,
      startedAt: new Date(),
    };
    const input: MediaWorkflowInput = {
      asset: assetRef,
      workflow: id,
      run: run.id,
    };
    // First, as the worker may be fast.
    await runs.add(run);
    try {
      await client.withDeadline(Date.now() + DEADLINE_MS, () =>
        client.workflow.start(workflowType, {
          taskQueue,
          workflowId: run.temporalId,
          workflowIdReusePolicy: 'ALLOW_DUPLICATE',
          workflowIdConflictPolicy: 'FAIL',
          workflowExecutionTimeout: `${MAX_RUN_HOURS} hours`,
          args: [input],
          memo: { run: run.id },
        }),
      );
      return run;
    } catch (error) {
      if (isNamed(error, 'WorkflowExecutionAlreadyStartedError')) {
        await runs.remove(run.id);
        return undefined;
      }
      // It stays, as it may have started anyway, such as after a timeout.
      throw error;
    }
  }

  /** The run with this ID, if it is still going on. */
  async findActive(id: string): Promise<Run | undefined> {
    const { runs, temporal } = this.options;
    const run = /^[0-9a-f-]{36}$/.test(id) ? await runs.get(id) : undefined;
    if (
      !run ||
      Date.now() - run.startedAt.getTime() > MAX_RUN_HOURS * 3_600_000
    ) {
      return undefined;
    }
    if ((this.active.get(id) ?? 0) > Date.now()) {
      return run;
    }
    this.active.delete(id);
    const client = await temporal.getClient(run.namespace);
    try {
      const { memo, status } = await client.withDeadline(
        Date.now() + DEADLINE_MS,
        () => client.workflow.getHandle(run.temporalId).describe(),
      );
      if (status.name !== 'RUNNING' || memo?.run !== id) {
        return undefined;
      }
    } catch (error) {
      if (isNamed(error, 'WorkflowNotFoundError')) {
        return undefined;
      }
      throw error;
    }
    for (const [other, until] of this.active) {
      if (until <= Date.now()) {
        this.active.delete(other);
      }
    }
    this.active.set(id, Date.now() + ACTIVE_CACHE_MS);
    return run;
  }
}
