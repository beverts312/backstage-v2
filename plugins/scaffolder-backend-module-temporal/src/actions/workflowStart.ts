import { Config } from '@backstage/config';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import type { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { startWorkflow } from '../startWorkflow';

const examples = [
  {
    description: 'Start a workflow and link to it',
    example: `steps:
  - id: provision
    name: Start provisioning
    action: temporal:workflow:start
    input:
      namespace: default
      taskQueue: infra
      workflowType: provisionBucket
      args:
        - name: \${{ parameters.name }}
output:
  links:
    - title: Follow it in Temporal
      url: \${{ steps.provision.output.url }}
`,
  },
  {
    description: 'Start one workflow per item, with IDs of your own',
    example: `steps:
  - id: onboard
    name: Onboard \${{ each.value }}
    each: \${{ parameters.users }}
    action: temporal:workflow:start
    input:
      namespace: default
      taskQueue: onboarding
      workflowType: onboardUser
      workflowId: onboard-\${{ each.value }}
      args:
        - \${{ each.value }}
`,
  },
];

/** `temporal:workflow:start`: start a workflow without waiting for it. */
export function createWorkflowStartAction(deps: {
  config: Config;
  temporal: TemporalClientService;
}) {
  return createTemplateAction({
    id: 'temporal:workflow:start',
    description: 'Starts a Temporal workflow, without waiting for its result',
    examples,
    supportsDryRun: true,
    schema: {
      input: {
        namespace: z =>
          z.string().min(1).describe('The Temporal namespace, e.g. default'),
        taskQueue: z =>
          z.string().min(1).describe('The task queue of the worker'),
        workflowType: z =>
          z.string().min(1).describe('The name of the workflow'),
        args: z =>
          z
            .array(z.any())
            .optional()
            .describe('The arguments of the workflow, in order'),
        workflowId: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              'The workflow ID. By default it is made from the task, the step and the input, so that a retry finds the same workflow',
            ),
        memo: z =>
          z
            .record(z.string(), z.any())
            .optional()
            .describe('Extra information to show with the workflow'),
        searchAttributes: z =>
          z
            .record(
              z.string(),
              z.union([
                z.string(),
                z.number(),
                z.boolean(),
                z.array(z.string()),
              ]),
            )
            .optional()
            .describe(
              'Search attributes, by name. They must exist in the namespace',
            ),
        workflowExecutionTimeout: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              'Stop the workflow after this time, e.g. 1 hour. Default: no limit',
            ),
        idReusePolicy: z =>
          z
            .enum([
              'ALLOW_DUPLICATE_FAILED_ONLY',
              'ALLOW_DUPLICATE',
              'REJECT_DUPLICATE',
            ])
            .optional()
            .describe(
              'When to run again if a workflow with this ID has ended: only if it did not complete (the default), always, or never. Otherwise the step uses the workflow that ended',
            ),
      },
      output: {
        workflowId: z => z.string().describe('The workflow ID'),
        runId: z => z.string().describe('The run ID'),
        url: z =>
          z
            .string()
            .optional()
            .describe(
              'The workflow in the Temporal UI, if the connection has a uiBaseUrl',
            ),
      },
    },
    async handler(ctx) {
      const { workflowId, runId, url } = await startWorkflow(
        deps,
        ctx,
        ctx.input,
      );
      ctx.output('workflowId', workflowId);
      ctx.output('runId', runId);
      if (url) {
        ctx.output('url', url);
      }
    },
  });
}
