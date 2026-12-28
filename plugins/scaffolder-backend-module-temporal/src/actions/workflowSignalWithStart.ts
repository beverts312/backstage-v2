import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { signalWithStart } from '../signalWorkflow';
import type { ActionDeps } from '../startWorkflow';
import { startInputSchema, startOutputSchema } from './startSchema';

const examples = [
  {
    description: 'Add an item to a workflow per team, and start it if needed',
    example: `steps:
  - id: order
    name: Add to the team's order
    action: temporal:workflow:signalWithStart
    input:
      namespace: default
      taskQueue: orders
      workflowType: teamOrder
      workflowId: order-\${{ parameters.team }}
      idReusePolicy: ALLOW_DUPLICATE
      args:
        - team: \${{ parameters.team }}
      signalName: addItem
      signalArgs:
        - \${{ parameters.item }}
`,
  },
];

/**
 * `temporal:workflow:signalWithStart`: send a signal to a workflow, and start
 * it if it isn't running.
 */
export function createWorkflowSignalWithStartAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'temporal:workflow:signalWithStart',
    description:
      'Sends a signal to a Temporal workflow, and starts the workflow first if it is not running',
    examples,
    supportsDryRun: true,
    schema: {
      input: {
        ...startInputSchema,
        signalName: z => z.string().min(1).describe('The name of the signal'),
        signalArgs: z =>
          z
            .array(z.any())
            .optional()
            .describe('The arguments of the signal, in order'),
      },
      output: startOutputSchema,
    },
    async handler(ctx) {
      const { signalName, signalArgs, ...input } = ctx.input;
      const { workflowId, runId, url } = await signalWithStart(
        deps,
        ctx,
        input,
        { signalName, signalArgs },
      );
      ctx.output('workflowId', workflowId);
      ctx.output('runId', runId);
      if (url) {
        ctx.output('url', url);
      }
    },
  });
}
