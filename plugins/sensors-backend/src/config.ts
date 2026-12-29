import { Config, readDurationFromConfig } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';

const STALE_AFTER = 'sensors.staleAfter';

export interface SensorsConfig {
  staleAfterMs: number;
  /** Who is told what changed: refs of users and groups. */
  audience: string[];
}

export function readSensorsConfig(config: Config): SensorsConfig {
  const staleAfterMs = durationToMilliseconds(
    config.has(STALE_AFTER)
      ? readDurationFromConfig(config, { key: STALE_AFTER })
      : // Ring's readings can be an hour old when they arrive.
        { hours: 2 },
  );
  if (!(staleAfterMs > 0)) {
    throw new InputError(`${STALE_AFTER} must be longer than 0`);
  }
  const audience = ['sensors.admins', 'sensors.readers'].flatMap(
    key => config.getOptionalStringArray(key) ?? [],
  );
  return {
    staleAfterMs,
    // Signals compares them exactly, and what users own is in lower case.
    audience: [...new Set(audience.map(ref => ref.toLowerCase()))],
  };
}
