import { ConflictError } from '@backstage/errors';
import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import {
  WorkflowNotFoundError,
  WorkflowUpdateFailedError,
} from '@temporalio/client';
import { readTemporalScaffolderConfig } from './config';
import { ExistingTarget, findAllowed } from './findWorkflow';
import { assertNamespaceAllowed, checkInputSize } from './policy';
import { ActionDeps, stepId } from './startWorkflow';
import { messagesOf, waitFor } from './waitFor';

export interface Update {
  updateName: string;
  args?: unknown[];
  updateId?: string;
}

/**
 * Updates a workflow and waits for the result. Temporal runs an update ID once
 * per run and keeps its result, also after the workflow has ended. So a retry
 * with the same ID gets the result of an earlier attempt.
 */
export async function updateWorkflow(
  deps: ActionDeps,
  ctx: Pick<
    ActionContext<any, any>,
    'isDryRun' | 'logger' | 'signal' | 'step' | 'task'
  >,
  target: Omit<ExistingTarget, 'runId'>,
  update: Update,
  timeout: { text: string; ms: number },
): Promise<unknown> {
  const { namespace, workflowId } = target;
  const { updateName, args = [] } = update;
  const config = readTemporalScaffolderConfig(deps.config);
  assertNamespaceAllowed(config, namespace);
  checkInputSize(config, args);
  const updateId =
    update.updateId ?? stepId(ctx, [namespace, workflowId, updateName, args]);
  // Not the arguments: they can have secrets in them.
  const summary = `the update '${updateName}' with ID '${updateId}' and ${args.length} argument(s) to workflow '${workflowId}' in namespace '${namespace}'`;
  if (ctx.isDryRun) {
    ctx.logger.info(`Dry run: would send ${summary}, if templates may use it`);
    return undefined;
  }

  const { client, workflow } = await findAllowed(deps, config, target);
  ctx.signal?.throwIfAborted();
  ctx.logger.info(
    `Sending ${summary}, and waiting up to ${timeout.text} for its result`,
  );
  const handle = client.workflow.getHandle(workflowId, workflow.runId);
  let outcome;
  try {
    outcome = await waitFor(
      { timeoutMs: timeout.ms, signal: ctx.signal },
      stop =>
        client.withAbortSignal(stop, () =>
          handle.executeUpdate<unknown, [any, ...any[]]>(updateName, {
            // The type wants at least one, but there may be none.
            args: args as [unknown, ...unknown[]],
            updateId,
          }),
        ),
    );
  } catch (e) {
    if (e instanceof WorkflowUpdateFailedError) {
      // Its validator refused it, or it failed later on.
      throw new Error(
        `The update '${updateName}' of workflow '${workflowId}' failed: ${messagesOf(
          e.cause ?? e,
        )}`,
        { cause: e },
      );
    }
    if (e instanceof WorkflowNotFoundError) {
      throw new ConflictError(
        `Workflow '${workflowId}' can't be updated, as it has ended`,
      );
    }
    throw new Error(
      `Could not wait for the update '${updateName}' of workflow '${workflowId}', which may still happen: ${messagesOf(
        e,
      )}`,
      { cause: e },
    );
  }
  if (outcome === 'timeout') {
    throw new Error(
      `The update '${updateName}' of workflow '${workflowId}' did not finish within ${timeout.text}. It may still happen`,
    );
  }
  if (outcome === 'aborted') {
    // Updates can't be cancelled.
    throw new Error(
      `The task was cancelled. The update '${updateName}' of workflow '${workflowId}' may still happen`,
    );
  }
  return outcome.value;
}
