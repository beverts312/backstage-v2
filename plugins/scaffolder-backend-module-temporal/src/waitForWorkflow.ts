import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  Client,
  WorkflowFailedError,
  WorkflowNotFoundError,
} from '@temporalio/client';
import type { StartedWorkflow } from './startWorkflow';

/** For requests that Temporal or a worker should answer right away. */
const REQUEST_TIMEOUT_MS = 10_000;

export interface WaitOptions {
  timeoutMs: number;
  /** Aborted when the scaffolder task is cancelled. */
  signal?: AbortSignal;
  /** Whether that cancels the workflow too. */
  cancelOnAbort: boolean;
  progress?: { query: string; intervalMs: number };
  logger: LoggerService;
}

/** The messages of an error and its causes, without repeats. */
function messagesOf(error: unknown): string {
  const messages: string[] = [];
  let next = error;
  while (next instanceof Error) {
    if (next.message && !messages.includes(next.message)) {
      messages.push(next.message);
    }
    next = next.cause;
  }
  return messages.join(': ') || 'no reason was given';
}

/** Writes what a query returns to the log when it changes. Never returns. */
async function logProgress(
  client: Client,
  workflow: StartedWorkflow,
  progress: { query: string; intervalMs: number },
  logger: LoggerService,
  stop: AbortSignal,
): Promise<never> {
  // This run, and not whatever has the workflow ID later, as only this one was
  // checked against the policy.
  const handle = client.workflow.getHandle(workflow.workflowId, workflow.runId);
  let last: string | undefined;
  let hasFailed = false;
  for (;;) {
    let message: string | undefined;
    let error: unknown;
    try {
      const value = await client.withDeadline(
        Date.now() + REQUEST_TIMEOUT_MS,
        () => handle.query<unknown>(progress.query),
      );
      message = typeof value === 'string' ? value : JSON.stringify(value);
    } catch (e) {
      error = e;
    }
    stop.throwIfAborted();
    // Once, and not for each message: Temporal has several for one problem.
    if (error && !hasFailed) {
      logger.warn(`Could not get the progress: ${messagesOf(error)}`);
    } else if (!error && message !== last) {
      logger.info(`Progress: ${message}`);
      last = message;
    }
    hasFailed = !!error;
    await sleep(progress.intervalMs, undefined, { signal: stop });
  }
}

async function requestCancel(
  client: Client,
  { workflowId, firstRunId }: StartedWorkflow,
): Promise<void> {
  // Without a run ID, so it also works if it continued as new. The first run ID
  // keeps it from reaching another workflow with this ID.
  const handle = client.workflow.getHandle(workflowId, undefined, {
    firstExecutionRunId: firstRunId,
  });
  try {
    await client.withDeadline(Date.now() + REQUEST_TIMEOUT_MS, () =>
      handle.cancel(),
    );
  } catch (e) {
    // It has just ended.
    if (!(e instanceof WorkflowNotFoundError)) {
      throw e;
    }
  }
}

/**
 * Waits for the result of a workflow that was checked against the policy.
 * Throws if it doesn't complete, takes too long, or the task is cancelled.
 */
export async function waitForWorkflow(
  client: Client,
  workflow: StartedWorkflow,
  options: WaitOptions,
): Promise<unknown> {
  const { timeoutMs, signal, cancelOnAbort, progress, logger } = options;
  const { workflowId, runId, url } = workflow;
  const where = url ? `: ${url}` : '';
  const stop = new AbortController();

  const result = async () => {
    try {
      const value = await client.withAbortSignal(stop.signal, () =>
        client.workflow.getHandle(workflowId, runId).result(),
      );
      return { value };
    } catch (e) {
      if (e instanceof WorkflowFailedError) {
        throw new Error(
          `Workflow '${workflowId}' failed: ${messagesOf(e.cause ?? e)}`,
          { cause: e },
        );
      }
      throw new Error(
        `Could not wait for workflow '${workflowId}', which may still be running: ${messagesOf(
          e,
        )}`,
        { cause: e },
      );
    }
  };
  const timeout = async () => {
    await sleep(timeoutMs, undefined, { signal: stop.signal });
    return 'timeout' as const;
  };
  const abort = async () => {
    if (!signal!.aborted) {
      await once(signal!, 'abort', { signal: stop.signal });
    }
    return 'aborted' as const;
  };

  let outcome: { value: unknown } | 'timeout' | 'aborted';
  try {
    outcome = await Promise.race([
      // First, as it also has to win if the task was cancelled already.
      ...(signal ? [abort()] : []),
      result(),
      timeout(),
      ...(progress
        ? [logProgress(client, workflow, progress, logger, stop.signal)]
        : []),
    ]);
  } finally {
    // Ends the others, and removes the listener from the task's signal, which
    // outlives this step.
    stop.abort();
  }

  if (outcome === 'timeout') {
    logger.warn(`Workflow '${workflowId}' is still running${where}`);
    throw new Error(
      `Workflow '${workflowId}' did not finish in time. It is still running${where}`,
    );
  }
  if (outcome === 'aborted') {
    if (!cancelOnAbort) {
      throw new Error(
        `The task was cancelled. Workflow '${workflowId}' goes on${where}`,
      );
    }
    try {
      await requestCancel(client, workflow);
    } catch (e) {
      throw new Error(
        `The task was cancelled, but workflow '${workflowId}' could not be, and may still be running${where} (${messagesOf(
          e,
        )})`,
        { cause: e },
      );
    }
    logger.info(`Asked workflow '${workflowId}' to cancel${where}`);
    throw new Error(
      `The task was cancelled, and so was workflow '${workflowId}'`,
    );
  }
  return outcome.value;
}
