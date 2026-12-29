import { Config, readDurationFromConfig } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { durationToMilliseconds } from '@backstage/types';

const TTL = 'media.signedUrls.ttl';
const DEFAULT_SECONDS = 60 * 60;
/** Neither S3 nor Cloud Storage signs for longer. */
const MAX_SECONDS = 7 * 24 * 60 * 60;

/** Reads `media.signedUrls.ttl`, in seconds; a bad one stops the backend. */
export function readSignedUrlTtl(config: Config): number {
  if (!config.has(TTL)) {
    return DEFAULT_SECONDS;
  }
  const seconds = Math.floor(
    durationToMilliseconds(readDurationFromConfig(config, { key: TTL })) / 1000,
  );
  if (!(seconds >= 1 && seconds <= MAX_SECONDS)) {
    throw new InputError(
      `Invalid config at ${TTL}: it must be from 1 second to 7 days`,
    );
  }
  return seconds;
}
