import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { signalWorkflow } from '../signalWorkflow';
import type { ActionDeps } from '../startWorkflow';
import { startOutputSchema } from './startSchema';

const examples = [
  {
    description: 'Approve a workflow that waits for it',
    example: `steps:
  - id: approve
    name: Approve
    action: temporal:workflow:signal
    input:
      namespace: default
      workflowId: \${{ parameters.workflowId }}
      signalName: approve
      args:
        - by: \${{ user.ref }}
`,
  },
];

/** `temporal:workflow:signal`: send a signal to a workflow. */
export function createWorkflowSignalAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'temporal:workflow:signal',
    description: 'Sends a signal to a running Temporal workflow',
    examples,
    supportsDryRun: true,
    schema: {
      input: {
        namespace: z =>
          z.string().min(1).describe('The Temporal namespace, e.g. default'),
        workflowId: z => z.string().min(1).describe('The workflow ID'),
        runId: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe('The run ID. Default: the latest run'),
        signalName: z => z.string().min(1).describe('The name of the signal'),
        args: z =>
          z
            .array(z.any())
            .optional()
            .describe('The arguments of the signal, in order'),
      },
      output: startOutputSchema,
    },
    async handler(ctx) {
      const { signalName, args, ...target } = ctx.input;
      const { workflowId, runId, url } = await signalWorkflow(
        deps,
        ctx,
        target,
        { signalName, signalArgs: args },
      );
      ctx.output('workflowId', workflowId);
      ctx.output('runId', runId);
      if (url) {
        ctx.output('url', url);
      }
    },
  });
}
