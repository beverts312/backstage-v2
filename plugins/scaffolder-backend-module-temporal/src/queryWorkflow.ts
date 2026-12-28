import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import { readTemporalScaffolderConfig } from './config';
import { ExistingTarget, findAllowed } from './findWorkflow';
import { assertNamespaceAllowed, checkInputSize } from './policy';
import type { ActionDeps } from './startWorkflow';
import { REQUEST_TIMEOUT_MS, messagesOf, waitFor } from './waitFor';

/** Queries a workflow, which may have ended. */
export async function queryWorkflow(
  deps: ActionDeps,
  ctx: Pick<ActionContext<any, any>, 'isDryRun' | 'logger' | 'signal'>,
  target: ExistingTarget,
  query: { queryName: string; args?: unknown[] },
): Promise<unknown> {
  const { namespace, workflowId } = target;
  const { queryName, args = [] } = query;
  const config = readTemporalScaffolderConfig(deps.config);
  assertNamespaceAllowed(config, namespace);
  checkInputSize(config, args);
  // Not the arguments: they can have secrets in them.
  const summary = `the query '${queryName}' with ${args.length} argument(s) to workflow '${workflowId}' in namespace '${namespace}'`;
  if (ctx.isDryRun) {
    ctx.logger.info(`Dry run: would send ${summary}, if templates may use it`);
    return undefined;
  }

  const { client, workflow } = await findAllowed(deps, config, target);
  ctx.logger.info(`Sending ${summary}`);
  const handle = client.workflow.getHandle(workflowId, workflow.runId);
  const failed = `Workflow '${workflowId}' did not answer the query '${queryName}'`;
  let outcome;
  try {
    outcome = await waitFor(
      { timeoutMs: REQUEST_TIMEOUT_MS, signal: ctx.signal },
      stop =>
        client.withAbortSignal(stop, () =>
          handle.query<unknown, unknown[]>(queryName, ...args),
        ),
    );
  } catch (e) {
    throw new Error(`${failed}: ${messagesOf(e)}`, { cause: e });
  }
  if (outcome === 'timeout') {
    throw new Error(
      `${failed} within ${
        REQUEST_TIMEOUT_MS / 1000
      } seconds. Is its worker running?`,
    );
  }
  if (outcome === 'aborted') {
    throw new Error('The task was cancelled');
  }
  return outcome.value;
}
