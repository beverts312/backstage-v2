import { createHash } from 'node:crypto';
import { Config } from '@backstage/config';
import { ConflictError } from '@backstage/errors';
import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import type { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import {
  Client,
  WorkflowExecutionAlreadyStartedError,
  WorkflowExecutionDescription,
  isGrpcServiceError,
} from '@temporalio/client';
import { assertSearchAttributesAllowed, auditFields } from './audit';
import { readTemporalScaffolderConfig } from './config';
import { WorkflowTarget, assertAllowed, checkInputSize } from './policy';

type SearchAttributeInput = string | number | boolean | string[];

/** The input of an action that starts a workflow. */
export interface StartInput extends WorkflowTarget {
  args?: unknown[];
  workflowId?: string;
  memo?: Record<string, unknown>;
  searchAttributes?: Record<string, SearchAttributeInput>;
  workflowExecutionTimeout?: string;
  idReusePolicy?:
    | 'ALLOW_DUPLICATE'
    | 'ALLOW_DUPLICATE_FAILED_ONLY'
    | 'REJECT_DUPLICATE';
}

export interface StartedWorkflow {
  workflowId: string;
  runId: string;
  /** The first of the runs it continued as new from, or `runId`. */
  firstRunId: string;
  /** Not set if the cluster has no `uiBaseUrl`. */
  url?: string;
}

/**
 * The same for every attempt at a step, so a retry finds its workflow. The
 * hash keeps the iterations of an `each` step apart, as they share a step ID.
 */
function defaultWorkflowId(
  ctx: Pick<ActionContext<any, any>, 'task' | 'step'>,
  { namespace, taskQueue, workflowType, args }: StartInput,
): string {
  const hash = createHash('sha256')
    .update(JSON.stringify([namespace, taskQueue, workflowType, args ?? []]))
    .digest('hex')
    .slice(0, 12);
  return ['backstage', ctx.task.id, ctx.step?.id, hash]
    .filter(Boolean)
    .join('-');
}

/** Temporal's reason, which the SDK hides behind a general message. */
function withReason(e: unknown): unknown {
  const cause = e instanceof Error ? e.cause : undefined;
  return isGrpcServiceError(cause)
    ? new Error(`Temporal could not start the workflow: ${cause.details}`)
    : e;
}

/**
 * Start a workflow, or join the one that an earlier attempt started. See
 * docs/task-recovery.md for why it works this way.
 */
export async function startWorkflow(
  deps: { config: Config; temporal: TemporalClientService },
  ctx: Pick<
    ActionContext<any, any>,
    'isDryRun' | 'logger' | 'signal' | 'step' | 'task' | 'templateInfo' | 'user'
  >,
  input: StartInput,
): Promise<StartedWorkflow> {
  const { namespace, taskQueue, workflowType, args = [], memo } = input;
  const config = readTemporalScaffolderConfig(deps.config);
  assertAllowed(config, input);
  assertSearchAttributesAllowed(Object.keys(input.searchAttributes ?? {}));
  const audit = auditFields(config, ctx, memo);
  const bytes = checkInputSize(config, {
    args,
    memo,
    searchAttributes: input.searchAttributes,
  });

  const workflowId = input.workflowId ?? defaultWorkflowId(ctx, input);
  // Not the arguments: they can have secrets in them.
  const summary = `workflow '${workflowId}' of type '${workflowType}' on task queue '${taskQueue}' in namespace '${namespace}', with ${args.length} argument(s) and ${bytes} bytes of input`;
  if (ctx.isDryRun) {
    const url = deps.temporal.getUiUrl(namespace, workflowId);
    ctx.logger.info(`Dry run: would start ${summary}`);
    return { workflowId, runId: 'dry-run', firstRunId: 'dry-run', url };
  }

  const client = await deps.temporal.getClient(namespace);
  // The task can be cancelled while this connects.
  ctx.signal?.throwIfAborted();
  ctx.logger.info(`Starting ${summary}`);
  const workflow = await startOrJoin(client, workflowId, input, audit);

  // It may be an existing workflow, with a template's own ID. So check what it
  // really is, before anything about it reaches the template.
  assertAllowed(config, {
    namespace,
    taskQueue: workflow.taskQueue,
    workflowType: workflow.type,
  });
  if (workflow.type !== workflowType) {
    throw new ConflictError(
      `Workflow ID '${workflowId}' is in use by a workflow of type '${workflow.type}', not '${workflowType}'`,
    );
  }

  const { runId } = workflow;
  const url = deps.temporal.getUiUrl(namespace, workflowId, runId);
  ctx.logger.info(
    `Workflow '${workflowId}' is ${workflow.status.name.toLowerCase()}${
      url ? `: ${url}` : ''
    }`,
  );
  const firstRunId = workflow.raw.workflowExecutionInfo?.firstRunId || runId;
  return { workflowId, runId, firstRunId, url };
}

async function startOrJoin(
  client: Client,
  workflowId: string,
  input: StartInput,
  audit: ReturnType<typeof auditFields>,
): Promise<WorkflowExecutionDescription> {
  let runId: string | undefined;
  try {
    const handle = await client.workflow.start(input.workflowType, {
      taskQueue: input.taskQueue,
      workflowId,
      args: input.args ?? [],
      workflowIdConflictPolicy: 'USE_EXISTING',
      workflowIdReusePolicy:
        input.idReusePolicy ?? 'ALLOW_DUPLICATE_FAILED_ONLY',
      workflowExecutionTimeout: input.workflowExecutionTimeout as any,
      // The untyped option, as a template doesn't say what type they have.
      // Temporal knows that from the namespace.
      searchAttributes: Object.fromEntries(
        Object.entries(input.searchAttributes ?? {}).map(([name, value]) => [
          name,
          (Array.isArray(value) ? value : [value]) as string[],
        ]),
      ),
      ...audit,
    });
    runId = handle.firstExecutionRunId;
  } catch (e) {
    // It has completed, or failed if the template doesn't allow another run.
    if (!(e instanceof WorkflowExecutionAlreadyStartedError)) {
      throw withReason(e);
    }
  }
  return client.workflow.getHandle(workflowId, runId).describe();
}
