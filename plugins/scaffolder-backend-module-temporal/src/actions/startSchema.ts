import type { z as zod } from 'zod/v3';

/** The scaffolder passes its own zod. */
type Z = typeof zod;

/** The input of every action that starts a workflow. */
export const startInputSchema = {
  namespace: (z: Z) =>
    z.string().min(1).describe('The Temporal namespace, e.g. default'),
  taskQueue: (z: Z) =>
    z.string().min(1).describe('The task queue of the worker'),
  workflowType: (z: Z) =>
    z.string().min(1).describe('The name of the workflow'),
  args: (z: Z) =>
    z
      .array(z.any())
      .optional()
      .describe('The arguments of the workflow, in order'),
  workflowId: (z: Z) =>
    z
      .string()
      .min(1)
      .optional()
      .describe(
        'The workflow ID. By default it is made from the task, the step and the input, so that a retry finds the same workflow',
      ),
  memo: (z: Z) =>
    z
      .record(z.string(), z.any())
      .optional()
      .describe('Extra information to show with the workflow'),
  searchAttributes: (z: Z) =>
    z
      .record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
      )
      .optional()
      .describe('Search attributes, by name. They must exist in the namespace'),
  workflowExecutionTimeout: (z: Z) =>
    z
      .string()
      .min(1)
      .optional()
      .describe(
        'Stop the workflow after this time, e.g. 1 hour. Default: no limit',
      ),
  idReusePolicy: (z: Z) =>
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
};

/** The output of every action that starts a workflow. */
export const startOutputSchema = {
  workflowId: (z: Z) => z.string().describe('The workflow ID'),
  runId: (z: Z) => z.string().describe('The run ID'),
  url: (z: Z) =>
    z
      .string()
      .optional()
      .describe(
        'The workflow in the Temporal UI, if the connection has a uiBaseUrl',
      ),
};
