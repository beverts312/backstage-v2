import { makeFieldSchema } from '@backstage/plugin-scaffolder-react';

export const fieldSchema = makeFieldSchema({
  output: z =>
    z.object({
      namespace: z.string().describe('The Temporal namespace'),
      taskQueue: z.string().describe('The task queue of the worker'),
      workflowType: z.string().describe('The name of the workflow'),
    }),
  uiOptions: z =>
    z.object({
      namespace: z
        .string()
        .optional()
        .describe('Only offer workers in this Temporal namespace'),
      worker: z
        .string()
        .optional()
        .describe(
          'Use this worker, by its entity reference, instead of asking for one',
        ),
      allowedWorkflowTypes: z
        .array(z.string())
        .optional()
        .describe('Only offer these workflow types. Empty: no limit'),
    }),
});

/** What the field returns, for the input of the `temporal:*` actions. */
export type PickedWorkflow = typeof fieldSchema.TOutput;

/**
 * The value of a required field without a choice. The form turns no value into
 * `{}`, which it accepts as a value for a required field.
 */
export const NOT_PICKED = { workflowType: '' } as PickedWorkflow;

/** Refuses a required field without a choice. */
export function validateWorkflow(
  value: Partial<PickedWorkflow> | undefined,
  validation: { addError(message: string): void },
): void {
  if (value?.workflowType === '') {
    validation.addError('Choose a workflow');
  }
}
