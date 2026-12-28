import { CustomErrorBase, ServiceUnavailableError } from '@backstage/errors';

/**
 * Google refused a change, e.g. because the thermostat is offline.
 *
 * @public
 */
export class NestCommandError extends CustomErrorBase {
  name = 'NestCommandError' as const;
}

/**
 * There were too many requests for what Google allows, so the next one has to
 * wait for a while.
 *
 * @public
 */
export class NestRateLimitError extends CustomErrorBase {
  name = 'NestRateLimitError' as const;
}

export const tooMany = (waitMs: number) =>
  new NestRateLimitError(
    `Too many requests for Nest. Try again in ${Math.ceil(
      waitMs / 1000,
    )} seconds.`,
  );

export const unavailable = (reason: string) =>
  new ServiceUnavailableError(`Could not use Nest: ${reason}`);

export const stopped = () =>
  new ServiceUnavailableError('The Nest service has stopped');
