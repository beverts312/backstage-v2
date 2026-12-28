import { createHash } from 'node:crypto';
import { ConflictError, NotFoundError } from '@backstage/errors';
import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import {
  Client,
  WorkflowExecutionAlreadyStartedError,
  WorkflowExecutionDescription,
  WorkflowNotFoundError,
} from '@temporalio/client';
import { readTemporalScaffolderConfig } from './config';
import {
  assertAllowed,
  assertNamespaceAllowed,
  checkInputSize,
} from './policy';
import {
  ActionDeps,
  StartContext,
  StartInput,
  StartedWorkflow,
  assertJoinable,
  dryRunWorkflow,
  prepareStart,
  toStartedWorkflow,
  withReason,
} from './startWorkflow';

export interface Signal {
  signalName: string;
  signalArgs?: unknown[];
}

type SignalContext = StartContext & Pick<ActionContext<any, any>, 'checkpoint'>;

/** The workflow, or undefined if Temporal doesn't have it. */
async function find(
  client: Client,
  workflowId: string,
  runId?: string,
): Promise<WorkflowExecutionDescription | undefined> {
  try {
    return await client.workflow.getHandle(workflowId, runId).describe();
  } catch (e) {
    if (e instanceof WorkflowNotFoundError) {
      return undefined;
    }
    throw e;
  }
}

/**
 * Runs `send`, unless an earlier attempt at this task did that for the same
 * signal and run. A retry of a task repeats its steps, also those that worked,
 * and Temporal would deliver the signal again.
 *
 * The checkpoint has the run in its key, so a workflow that was started again
 * gets the signal too.
 */
async function sendOnce(
  ctx: SignalContext,
  runId: string,
  { signalName, signalArgs = [] }: Signal,
  send: () => Promise<void>,
): Promise<void> {
  const hash = createHash('sha256')
    .update(JSON.stringify([runId, signalName, signalArgs]))
    .digest('hex');
  let isSent = false;
  await ctx.checkpoint({
    key: `temporal.signal.${hash}`,
    fn: async () => {
      await send();
      isSent = true;
      return true;
    },
  });
  ctx.logger.info(
    isSent
      ? `Sent the signal '${signalName}'`
      : `An earlier attempt has sent the signal '${signalName}' already`,
  );
}

/** Signals this very run, which must have been checked against the policy. */
async function signalRun(
  ctx: SignalContext,
  client: Client,
  workflow: WorkflowExecutionDescription,
  signal: Signal,
): Promise<void> {
  const { workflowId, runId, status, closeTime } = workflow;
  await sendOnce(ctx, runId, signal, async () => {
    if (closeTime) {
      throw new ConflictError(
        `Workflow '${workflowId}' can't get the signal '${
          signal.signalName
        }', as it has ended: it is ${status.name.toLowerCase()}`,
      );
    }
    ctx.signal?.throwIfAborted();
    try {
      await client.workflow
        .getHandle(workflowId, runId)
        .signal(signal.signalName, ...(signal.signalArgs ?? []));
    } catch (e) {
      if (e instanceof WorkflowNotFoundError) {
        throw new ConflictError(
          `Workflow '${workflowId}' ended before it got the signal '${signal.signalName}'`,
        );
      }
      throw e;
    }
  });
}

const describeSignal = ({ signalName, signalArgs = [] }: Signal) =>
  // Not the arguments: they can have secrets in them.
  `the signal '${signalName}' with ${signalArgs.length} argument(s)`;

/** Signals a workflow that exists. */
export async function signalWorkflow(
  deps: ActionDeps,
  ctx: SignalContext,
  target: { namespace: string; workflowId: string; runId?: string },
  signal: Signal,
): Promise<StartedWorkflow> {
  const { namespace, workflowId, runId } = target;
  const config = readTemporalScaffolderConfig(deps.config);
  assertNamespaceAllowed(config, namespace);
  checkInputSize(config, signal.signalArgs);
  if (ctx.isDryRun) {
    ctx.logger.info(
      `Dry run: would send ${describeSignal(
        signal,
      )} to workflow '${workflowId}' in namespace '${namespace}', if templates may use it`,
    );
    return dryRunWorkflow(deps, namespace, workflowId, runId);
  }

  const client = await deps.temporal.getClient(namespace);
  const workflow = await find(client, workflowId, runId);
  if (!workflow) {
    throw new NotFoundError(
      `There is no workflow '${workflowId}'${
        runId ? ` with run ID '${runId}'` : ''
      } in namespace '${namespace}'`,
    );
  }
  assertAllowed(config, {
    namespace,
    taskQueue: workflow.taskQueue,
    workflowType: workflow.type,
  });
  const found = toStartedWorkflow(deps, ctx, namespace, workflow);
  await signalRun(ctx, client, workflow, signal);
  return found;
}

/** Signals a workflow, and starts it if it isn't running. */
export async function signalWithStart(
  deps: ActionDeps,
  ctx: SignalContext,
  input: StartInput,
  signal: Signal,
): Promise<StartedWorkflow> {
  const { namespace, workflowType } = input;
  const { config, workflowId, summary, options } = prepareStart(
    deps,
    ctx,
    input,
    { signalArgs: signal.signalArgs },
  );
  if (ctx.isDryRun) {
    ctx.logger.info(
      `Dry run: would send ${describeSignal(
        signal,
      )}, and start ${summary}, unless it is running`,
    );
    return dryRunWorkflow(deps, namespace, workflowId);
  }

  const client = await deps.temporal.getClient(namespace);
  const join = async (workflow: WorkflowExecutionDescription) => {
    assertJoinable(config, input, workflow);
    await signalRun(ctx, client, workflow, signal);
    return toStartedWorkflow(deps, ctx, namespace, workflow);
  };

  // Temporal's signal-with-start signals any running workflow with the ID, and
  // can't be told not to. So one that is running is checked and signalled here.
  // What remains is one that starts between this and the next request.
  const existing = await find(client, workflowId);
  if (existing && !existing.closeTime) {
    return join(existing);
  }

  ctx.signal?.throwIfAborted();
  ctx.logger.info(`Starting ${summary}`);
  let runId: string;
  try {
    const handle = await client.workflow.signalWithStart(workflowType, {
      ...options,
      signal: signal.signalName,
      signalArgs: signal.signalArgs ?? [],
    });
    runId = handle.signaledRunId;
  } catch (e) {
    if (!(e instanceof WorkflowExecutionAlreadyStartedError)) {
      throw withReason(e);
    }
    // It has ended, and may not run again. That is fine if it got the signal.
    return join(await client.workflow.getHandle(workflowId).describe());
  }
  await sendOnce(ctx, runId, signal, async () => {});
  const workflow = await client.workflow
    .getHandle(workflowId, runId)
    .describe();
  assertJoinable(config, input, workflow);
  return toStartedWorkflow(deps, ctx, namespace, workflow);
}
