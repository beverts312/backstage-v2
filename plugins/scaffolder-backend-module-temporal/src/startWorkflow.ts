import { createHash } from 'node:crypto';
import { Config } from '@backstage/config';
import { ConflictError } from '@backstage/errors';
import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import type { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import {
  WorkflowExecutionAlreadyStartedError,
  WorkflowExecutionDescription,
  isGrpcServiceError,
} from '@temporalio/client';
import { assertSearchAttributesAllowed, auditFields } from './audit';
import {
  TemporalScaffolderConfig,
  readTemporalScaffolderConfig,
} from './config';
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
export function withReason(e: unknown): unknown {
  const cause = e instanceof Error ? e.cause : undefined;
  return isGrpcServiceError(cause)
    ? new Error(`Temporal could not start the workflow: ${cause.details}`)
    : e;
}

/** The parts of a scaffolder action's context that starting needs. */
export type StartContext = Pick<
  ActionContext<any, any>,
  'isDryRun' | 'logger' | 'signal' | 'step' | 'task' | 'templateInfo' | 'user'
>;

export interface ActionDeps {
  config: Config;
  temporal: TemporalClientService;
}

/**
 * Checks what a template wants to start, before anything is sent. `extra` is
 * for what else goes to the workflow, and counts for the size.
 */
export function prepareStart(
  deps: ActionDeps,
  ctx: StartContext,
  input: StartInput,
  extra: Record<string, unknown> = {},
) {
  const { namespace, taskQueue, workflowType, args = [], memo } = input;
  const config = readTemporalScaffolderConfig(deps.config);
  assertAllowed(config, input);
  assertSearchAttributesAllowed(Object.keys(input.searchAttributes ?? {}));
  const audit = auditFields(config, ctx, memo);
  const bytes = checkInputSize(config, {
    args,
    memo,
    searchAttributes: input.searchAttributes,
    ...extra,
  });
  const workflowId = input.workflowId ?? defaultWorkflowId(ctx, input);
  return {
    config,
    workflowId,
    // Not the arguments: they can have secrets in them.
    summary: `workflow '${workflowId}' of type '${workflowType}' on task queue '${taskQueue}' in namespace '${namespace}', with ${args.length} argument(s) and ${bytes} bytes of input`,
    options: {
      taskQueue,
      workflowId,
      args,
      workflowIdConflictPolicy: 'USE_EXISTING' as const,
      workflowIdReusePolicy:
        input.idReusePolicy ?? ('ALLOW_DUPLICATE_FAILED_ONLY' as const),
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
    },
  };
}

/** What a dry run says that it started. */
export function dryRunWorkflow(
  { temporal }: ActionDeps,
  namespace: string,
  workflowId: string,
  runId: string = 'dry-run',
): StartedWorkflow {
  const url = temporal.getUiUrl(namespace, workflowId);
  return { workflowId, runId, firstRunId: runId, url };
}

/**
 * Checks a workflow that may have existed already, with a template's own ID, by
 * what it really is. Do this before anything about it reaches the template.
 */
export function assertJoinable(
  config: TemporalScaffolderConfig,
  { namespace, workflowType }: StartInput,
  workflow: WorkflowExecutionDescription,
): void {
  assertAllowed(config, {
    namespace,
    taskQueue: workflow.taskQueue,
    workflowType: workflow.type,
  });
  if (workflow.type !== workflowType) {
    throw new ConflictError(
      `Workflow ID '${workflow.workflowId}' is in use by a workflow of type '${workflow.type}', not '${workflowType}'`,
    );
  }
}

/** Logs a workflow that was checked, and returns where it is. */
export function toStartedWorkflow(
  { temporal }: ActionDeps,
  { logger }: Pick<StartContext, 'logger'>,
  namespace: string,
  workflow: WorkflowExecutionDescription,
): StartedWorkflow {
  const { workflowId, runId, status } = workflow;
  const firstRunId = workflow.raw.workflowExecutionInfo?.firstRunId || runId;
  const url = temporal.getUiUrl(namespace, workflowId, runId);
  logger.info(
    `Workflow '${workflowId}' is ${status.name.toLowerCase()}${
      url ? `: ${url}` : ''
    }`,
  );
  return { workflowId, runId, firstRunId, url };
}

/**
 * Start a workflow, or join the one that an earlier attempt started. See
 * docs/task-recovery.md for why it works this way.
 */
export async function startWorkflow(
  deps: ActionDeps,
  ctx: StartContext,
  input: StartInput,
): Promise<StartedWorkflow> {
  const { namespace, workflowType } = input;
  const { config, workflowId, summary, options } = prepareStart(
    deps,
    ctx,
    input,
  );
  if (ctx.isDryRun) {
    ctx.logger.info(`Dry run: would start ${summary}`);
    return dryRunWorkflow(deps, namespace, workflowId);
  }

  const client = await deps.temporal.getClient(namespace);
  // The task can be cancelled while this connects.
  ctx.signal?.throwIfAborted();
  ctx.logger.info(`Starting ${summary}`);
  let runId: string | undefined;
  try {
    const handle = await client.workflow.start(workflowType, options);
    runId = handle.firstExecutionRunId;
  } catch (e) {
    // It has completed, or failed if the template doesn't allow another run.
    if (!(e instanceof WorkflowExecutionAlreadyStartedError)) {
      throw withReason(e);
    }
  }
  const workflow = await client.workflow
    .getHandle(workflowId, runId)
    .describe();
  assertJoinable(config, input, workflow);
  return toStartedWorkflow(deps, ctx, namespace, workflow);
}
