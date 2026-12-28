import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { DEFAULT_TIMEOUT, toMs } from '../duration';
import type { ActionDeps } from '../startWorkflow';
import { updateWorkflow } from '../updateWorkflow';

const examples = [
  {
    description: 'Change a running workflow, and use what the update returns',
    example: `steps:
  - id: rename
    name: Rename
    action: temporal:workflow:update
    input:
      namespace: default
      workflowId: \${{ parameters.workflowId }}
      updateName: rename
      args:
        - \${{ parameters.name }}
output:
  text:
    - title: Old name
      content: \${{ steps.rename.output.result.from }}
`,
  },
];

/** `temporal:workflow:update`: change a workflow and wait for the result. */
export function createWorkflowUpdateAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'temporal:workflow:update',
    description:
      'Sends an update to a running Temporal workflow, and waits for its result',
    examples,
    supportsDryRun: true,
    schema: {
      input: {
        namespace: z =>
          z.string().min(1).describe('The Temporal namespace, e.g. default'),
        workflowId: z =>
          z
            .string()
            .min(1)
            .describe('The workflow ID. The update goes to its latest run'),
        updateName: z => z.string().min(1).describe('The name of the update'),
        args: z =>
          z
            .array(z.any())
            .optional()
            .describe('The arguments of the update, in order'),
        updateId: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              'Temporal runs an update with the same ID once. By default it is made from the task, the step and the input, so that a retry gets the same result',
            ),
        timeout: z =>
          z
            .string()
            .min(1)
            .optional()
            .describe(
              `How long to wait, e.g. 30m. After that the step fails, and the update may still happen. Default: ${DEFAULT_TIMEOUT}`,
            ),
      },
      output: {
        result: z =>
          z.any().describe('What the update returned. Not set in a dry run'),
      },
    },
    async handler(ctx) {
      const {
        namespace,
        workflowId,
        timeout = DEFAULT_TIMEOUT,
        ...update
      } = ctx.input;
      const result = await updateWorkflow(
        deps,
        ctx,
        { namespace, workflowId },
        update,
        { text: timeout, ms: toMs('timeout', timeout) },
      );
      if (result !== undefined) {
        ctx.output('result', result as any);
      }
    },
  });
}
