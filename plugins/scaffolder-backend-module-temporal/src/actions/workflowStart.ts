import { Config } from '@backstage/config';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import type { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { startWorkflow } from '../startWorkflow';
import { startInputSchema, startOutputSchema } from './startSchema';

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
      input: startInputSchema,
      output: startOutputSchema,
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
