import { InputError } from '@backstage/errors';
import { msToNumber } from '@temporalio/common/time';

/** For steps that wait. Longer ones take up a slot for tasks. */
export const DEFAULT_TIMEOUT = '10m';

const SECOND = 1000;
/** About as long as a timer can be. Longer ones end right away. */
const MAX_WAIT = 24 * 24 * 60 * 60 * SECOND;

/** Parses the input `name`, such as `30s` or `10m`. At least a second. */
export function toMs(name: string, value: string): number {
  let ms: number;
  try {
    ms = msToNumber(value as any);
  } catch {
    ms = NaN;
  }
  if (!(ms >= SECOND && ms <= MAX_WAIT)) {
    throw new InputError(
      `Invalid ${name} '${value}': must be a time such as 30s or 10m, from 1 second to 24 days`,
    );
  }
  return ms;
}
