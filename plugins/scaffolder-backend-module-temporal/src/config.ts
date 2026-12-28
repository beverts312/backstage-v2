import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** One entry of `temporal.scaffolder.allow`. `*` stands for any text. */
export interface AllowRule {
  namespace: string;
  /** Any, if undefined. */
  taskQueue?: string;
  /** Any, if undefined. */
  workflowType?: string;
}

/** The `temporal.scaffolder` config. */
export interface TemporalScaffolderConfig {
  allow: AllowRule[];
  maxInputBytes: number;
  auditSearchAttributes: boolean;
}

/** Well below Temporal's own limit of 2 MB per payload. */
const DEFAULT_MAX_INPUT_BYTES = 256 * 1024;

/** Reads and checks `temporal.scaffolder`. */
export function readTemporalScaffolderConfig(
  config: Config,
): TemporalScaffolderConfig {
  const scaffolder = config.getOptionalConfig('temporal.scaffolder');
  const maxInputBytes =
    scaffolder?.getOptionalNumber('maxInputBytes') ?? DEFAULT_MAX_INPUT_BYTES;
  if (!Number.isSafeInteger(maxInputBytes) || maxInputBytes <= 0) {
    throw new InputError(
      `Invalid config at temporal.scaffolder.maxInputBytes: must be a positive whole number, got ${maxInputBytes}`,
    );
  }
  return {
    allow: (scaffolder?.getOptionalConfigArray('allow') ?? []).map(rule => ({
      namespace: rule.getString('namespace'),
      taskQueue: rule.getOptionalString('taskQueue'),
      workflowType: rule.getOptionalString('workflowType'),
    })),
    maxInputBytes,
    auditSearchAttributes:
      scaffolder?.getOptionalBoolean('auditSearchAttributes') ?? false,
  };
}
