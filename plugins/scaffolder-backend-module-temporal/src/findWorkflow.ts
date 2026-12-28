import { NotFoundError } from '@backstage/errors';
import {
  Client,
  WorkflowExecutionDescription,
  WorkflowNotFoundError,
} from '@temporalio/client';
import type { TemporalScaffolderConfig } from './config';
import { assertAllowed, assertNamespaceAllowed } from './policy';
import type { ActionDeps } from './startWorkflow';

/** A workflow that a template says exists. */
export interface ExistingTarget {
  namespace: string;
  workflowId: string;
  /** The latest, if undefined. */
  runId?: string;
}

/** The workflow, or undefined if Temporal doesn't have it. */
export async function find(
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
 * Finds a workflow and refuses it if templates may not use it. Use the run ID
 * that Temporal gives for what comes next, as only that run was checked.
 */
export async function findAllowed(
  deps: ActionDeps,
  config: TemporalScaffolderConfig,
  { namespace, workflowId, runId }: ExistingTarget,
): Promise<{ client: Client; workflow: WorkflowExecutionDescription }> {
  assertNamespaceAllowed(config, namespace);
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
  return { client, workflow };
}
