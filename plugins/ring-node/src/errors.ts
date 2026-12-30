import {
  CustomErrorBase,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';

/**
 * There is no Ring account to use. An admin has to link one, or link it again if
 * `reason` is `expired`.
 *
 * @public
 */
export class RingLinkError extends CustomErrorBase {
  name = 'RingLinkError' as const;

  constructor(readonly reason: 'not-linked' | 'expired', message?: string) {
    super(
      message ??
        (reason === 'expired'
          ? 'Ring does not accept the link any more. Link the account again.'
          : 'No Ring account is linked'),
    );
  }
}

/**
 * Ring isn't done with a recording yet. The same request can work in some seconds.
 *
 * @public
 */
export class RingNotReadyError extends CustomErrorBase {
  name = 'RingNotReadyError' as const;
}

/**
 * There were too many requests for what Ring allows, so the next one has to wait.
 *
 * @public
 */
export class RingRateLimitError extends CustomErrorBase {
  name = 'RingRateLimitError' as const;
}

export const tooMany = (waitMs: number) =>
  new RingRateLimitError(
    `Too many requests for Ring. Try again in ${Math.ceil(
      waitMs / 1000,
    )} seconds.`,
  );

export const unavailable = (reason: string) =>
  new ServiceUnavailableError(`Could not use Ring: ${reason}`);

export const stopped = () =>
  new ServiceUnavailableError('The Ring service has stopped');

export const notFound = (what: string) => new NotFoundError(what);
