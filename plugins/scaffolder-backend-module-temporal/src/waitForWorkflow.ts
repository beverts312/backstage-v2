import { setTimeout as sleep } from 'node:timers/promises';
import type { LoggerService } from '@backstage/backend-plugin-api';
import {
  Client,
  WorkflowFailedError,
  WorkflowNotFoundError,
} from '@temporalio/client';
import type { StartedWorkflow } from './startWorkflow';
import { REQUEST_TIMEOUT_MS, messagesOf, waitFor } from './waitFor';

/** Keeps a big query result from filling the task log. */
const MAX_PROGRESS_LENGTH = 1000;

export interface WaitOptions {
  timeoutMs: number;
  /** Aborted when the scaffolder task is cancelled. */
  signal?: AbortSignal;
  /** Whether that cancels the workflow too. */
  cancelOnAbort: boolean;
  progress?: { query: string; intervalMs: number };
  logger: LoggerService;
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
      logger.info(`Progress: ${message?.slice(0, MAX_PROGRESS_LENGTH)}`);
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

  const result = async (stop: AbortSignal) => {
    try {
      return await client.withAbortSignal(stop, () =>
        client.workflow.getHandle(workflowId, runId).result(),
      );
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

  const outcome = await waitFor({ timeoutMs, signal }, stop =>
    Promise.race([
      result(stop),
      ...(progress
        ? [logProgress(client, workflow, progress, logger, stop)]
        : []),
    ]),
  );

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
