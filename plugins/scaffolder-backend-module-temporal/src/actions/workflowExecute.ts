import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import type { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { msToNumber } from '@temporalio/common/time';
import { startWorkflow } from '../startWorkflow';
import { waitForWorkflow } from '../waitForWorkflow';
import { startInputSchema, startOutputSchema } from './startSchema';

const DEFAULT_TIMEOUT = '10m';
const DEFAULT_PROGRESS_INTERVAL = '10s';

const SECOND = 1000;
/** About as long as a timer can be. Longer ones end right away. */
const MAX_WAIT = 24 * 24 * 60 * 60 * SECOND;

const examples = [
  {
    description: 'Run a workflow and use its result',
    example: `steps:
  - id: provision
    name: Provision the bucket
    action: temporal:workflow:execute
    input:
      namespace: default
      taskQueue: infra
      workflowType: provisionBucket
      args:
        - name: \${{ parameters.name }}
output:
  text:
    - title: Bucket
      content: \${{ steps.provision.output.result.arn }}
`,
  },
  {
    description: 'Show the progress of a slower workflow in the task log',
    example: `steps:
  - id: provision
    name: Provision the cluster
    action: temporal:workflow:execute
    input:
      namespace: default
      taskQueue: infra
      workflowType: provisionCluster
      timeout: 30m
      progressQuery: progress
`,
  },
];

function toMs(name: string, value: string, min: number): number {
  let ms: number;
  try {
    ms = msToNumber(value as any);
  } catch {
    ms = NaN;
  }
  if (!(ms >= min && ms <= MAX_WAIT)) {
    throw new InputError(
      `Invalid ${name} '${value}': must be a time such as 30s or 10m, from ${
        min / SECOND
      } second to 24 days`,
    );
  }
  return ms;
}

/** `temporal:workflow:execute`: start a workflow and wait for its result. */
export function createWorkflowExecuteAction(deps: {
  config: Config;
  temporal: TemporalClientService;
}) {
  return createTemplateAction({
    id: 'temporal:workflow:execute',
    description:
      'Starts a Temporal workflow, or joins the one with the same ID, and waits for its result',
    examples,
    supportsDryRun: true,
    schema: {
      input: {
        ...startInputSchema,
        timeout: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              `How long to wait, e.g. 30m. After that the step fails, and the workflow goes on. Default: ${DEFAULT_TIMEOUT}`,
            ),
        progressQuery: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              'A query of the workflow. What it returns is written to the task log when it changes',
            ),
        progressInterval: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              `How often to send the query. Default: ${DEFAULT_PROGRESS_INTERVAL}`,
            ),
        cancelOnAbort: z =>
          z
            .boolean()
            .optional()
            .describe(
              'Whether cancelling the task cancels the workflow. Default: true',
            ),
      },
      output: {
        ...startOutputSchema,
        result: z =>
          z.any().describe('What the workflow returned. Not set in a dry run'),
      },
    },
    async handler(ctx) {
      const {
        timeout = DEFAULT_TIMEOUT,
        progressQuery,
        progressInterval = DEFAULT_PROGRESS_INTERVAL,
        cancelOnAbort = true,
        ...input
      } = ctx.input;
      // Before anything starts.
      const timeoutMs = toMs('timeout', timeout, SECOND);
      const intervalMs = toMs('progressInterval', progressInterval, SECOND);

      const workflow = await startWorkflow(deps, ctx, input);
      ctx.output('workflowId', workflow.workflowId);
      ctx.output('runId', workflow.runId);
      if (workflow.url) {
        ctx.output('url', workflow.url);
      }
      if (ctx.isDryRun) {
        return;
      }

      ctx.logger.info(`Waiting up to ${timeout} for its result`);
      const result = await waitForWorkflow(
        await deps.temporal.getClient(input.namespace),
        workflow,
        {
          timeoutMs,
          signal: ctx.signal,
          cancelOnAbort,
          progress: progressQuery
            ? { query: progressQuery, intervalMs }
            : undefined,
          logger: ctx.logger,
        },
      );
      if (result !== undefined) {
        ctx.output('result', result as any);
      }
    },
  });
}
