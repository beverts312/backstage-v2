import { Config, readDurationFromConfig } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';

const STALE_AFTER = 'smartHome.staleAfter';

/** How old a reading may be before it no longer says how it is now. */
export function readStaleAfterMs(config: Config): number {
  const staleAfterMs = durationToMilliseconds(
    config.has(STALE_AFTER)
      ? readDurationFromConfig(config, { key: STALE_AFTER })
      : // Ring's readings can be an hour old when they arrive.
        { hours: 2 },
  );
  if (!(staleAfterMs > 0)) {
    throw new InputError(`${STALE_AFTER} must be longer than 0`);
  }
  return staleAfterMs;
}
