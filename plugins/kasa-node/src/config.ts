import { Config, readDurationFromConfig } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';

const DEFAULT_POLL_MS = 10_000;
const MIN_POLL_MS = 2_000;
const MAX_POLL_MS = 60 * 60 * 1000;

/** Reads and checks `kasa.pollInterval`; a bad one stops the backend. */
export function readPollIntervalMs(config: Config): number {
  const key = 'kasa.pollInterval';
  if (!config.has(key)) {
    return DEFAULT_POLL_MS;
  }
  const ms = durationToMilliseconds(readDurationFromConfig(config, { key }));
  if (!(ms >= MIN_POLL_MS && ms <= MAX_POLL_MS)) {
    throw new InputError(
      `Invalid config at ${key}: it must be from 2 seconds to 1 hour`,
    );
  }
  return ms;
}
