import { InputError, NotAllowedError } from '@backstage/errors';
import { TemporalScaffolderConfig } from './config';

/** The workflow that a step wants to use. */
export interface WorkflowTarget {
  namespace: string;
  taskQueue: string;
  workflowType: string;
}

/** Whether a value matches a pattern, in which `*` stands for any text. */
function matches(pattern: string | undefined, value: string): boolean {
  if (pattern === undefined) {
    return true;
  }
  const source = pattern
    .split('*')
    .map(text => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}$`, 's').test(value);
}

/**
 * Refuses a workflow that no rule in `temporal.scaffolder.allow` matches.
 *
 * Every action calls this before it does anything, also in a dry run. An
 * action that uses a workflow that already exists has to pass what Temporal
 * says about that workflow, not what the template says.
 */
export function assertAllowed(
  config: Pick<TemporalScaffolderConfig, 'allow'>,
  target: WorkflowTarget,
): void {
  const { namespace, taskQueue, workflowType } = target;
  const allowed = config.allow.some(
    rule =>
      matches(rule.namespace, namespace) &&
      matches(rule.taskQueue, taskQueue) &&
      matches(rule.workflowType, workflowType),
  );
  if (!allowed) {
    throw new NotAllowedError(
      `Templates may not use workflow type '${workflowType}' on task queue '${taskQueue}' in namespace '${namespace}'. To allow it, add a rule to temporal.scaffolder.allow in the app config`,
    );
  }
}

/**
 * Refuses a namespace that has no rules at all. For actions that only know a
 * workflow's ID: do this before asking Temporal what the workflow is.
 */
export function assertNamespaceAllowed(
  config: Pick<TemporalScaffolderConfig, 'allow'>,
  namespace: string,
): void {
  if (!config.allow.some(rule => matches(rule.namespace, namespace))) {
    throw new NotAllowedError(
      `Templates may not use workflows in namespace '${namespace}'. To allow it, add a rule to temporal.scaffolder.allow in the app config`,
    );
  }
}

/**
 * The size of what a step sends to a workflow, in bytes of JSON. Refuses more
 * than `temporal.scaffolder.maxInputBytes`.
 *
 * Log this size and not the input itself, which can have secrets in it.
 */
export function checkInputSize(
  config: Pick<TemporalScaffolderConfig, 'maxInputBytes'>,
  input: unknown,
): number {
  const bytes = Buffer.byteLength(JSON.stringify(input) ?? '');
  if (bytes > config.maxInputBytes) {
    throw new InputError(
      `The input for the workflow is ${bytes} bytes, over the limit of ${config.maxInputBytes} in temporal.scaffolder.maxInputBytes`,
    );
  }
  return bytes;
}
