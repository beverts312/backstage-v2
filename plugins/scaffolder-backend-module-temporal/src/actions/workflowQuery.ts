import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { queryWorkflow } from '../queryWorkflow';
import type { ActionDeps } from '../startWorkflow';

const examples = [
  {
    description: 'Show how far a workflow is',
    example: `steps:
  - id: progress
    name: Get the progress
    action: temporal:workflow:query
    input:
      namespace: default
      workflowId: \${{ parameters.workflowId }}
      queryName: progress
output:
  text:
    - title: Progress
      content: \${{ steps.progress.output.result.completed }} steps done
`,
  },
];

/** `temporal:workflow:query`: ask a workflow for something. */
export function createWorkflowQueryAction(deps: ActionDeps) {
  return createTemplateAction({
    id: 'temporal:workflow:query',
    description: 'Queries a Temporal workflow, which may have ended',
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
        queryName: z => z.string().min(1).describe('The name of the query'),
        args: z =>
          z
            .array(z.any())
            .optional()
            .describe('The arguments of the query, in order'),
      },
      output: {
        result: z =>
          z.any().describe('What the query returned. Not set in a dry run'),
      },
    },
    async handler(ctx) {
      const { queryName, args, ...target } = ctx.input;
      const result = await queryWorkflow(deps, ctx, target, {
        queryName,
        args,
      });
      if (result !== undefined) {
        ctx.output('result', result as any);
      }
    },
  });
}
