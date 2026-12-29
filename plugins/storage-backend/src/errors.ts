import {
  CustomErrorBase,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';

/** Its status code is how Backstage's error handler knows what to answer. */
export class TooLargeError extends CustomErrorBase {
  name = 'TooLargeError' as const;
  readonly statusCode = 413;
}

/** Errors that say themselves what is wrong, and are safe to pass on. */
const OWN_ERRORS = ['ConflictError', 'InputError', 'NotFoundError'];

/** Those of AWS and Google when the backend's credentials aren't there, or no good. */
const NO_ACCESS = [
  'AccessDenied',
  'AccessDeniedException',
  'CredentialsProviderError',
  'ExpiredToken',
  'Forbidden',
  'InvalidAccessKeyId',
  'InvalidClientTokenId',
  'SignatureDoesNotMatch',
];

/**
 * Turns an error of S3 or Cloud Storage into one for the user. It has none of the
 * original message, which can name accounts and roles. That is for the log.
 */
export function toUserError(error: unknown, maxUploadBytes: number): Error {
  const e = (error ?? {}) as Error & {
    code?: unknown;
    $metadata?: { httpStatusCode?: number };
  };
  if (OWN_ERRORS.includes(e.name)) {
    return e;
  }
  if (e.name === 'ObjectTooLargeError') {
    return new TooLargeError(
      `The file is too large. The limit is ${maxUploadBytes} bytes`,
    );
  }
  const status = e.$metadata?.httpStatusCode ?? Number(e.code);
  if (e.name === 'NoSuchBucket' || status === 404) {
    return new NotFoundError('The bucket does not exist');
  }
  if (
    NO_ACCESS.includes(e.name) ||
    [401, 403].includes(status) ||
    /default credentials/i.test(e.message ?? '')
  ) {
    return new ServiceUnavailableError(
      'Backstage has no access to this bucket. Its credentials need to be set up, or need more rights',
    );
  }
  return new ServiceUnavailableError('The bucket cannot be used right now');
}
