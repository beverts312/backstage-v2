/** Trying again doesn't help. The message is for the user. */
export class ExportFailure extends Error {}

/** Those of Ring that say themselves what is wrong, and pass. */
const PASSING = [
  'RingNotReadyError',
  'RingRateLimitError',
  'ServiceUnavailableError',
];

/** Those of a file system that Backstage may not write to. */
const READ_ONLY = ['EACCES', 'EPERM', 'EROFS'];

/** Those of AWS and Google when the backend's credentials aren't there, or no good. */
const NO_ACCESS = [
  'AccessDenied',
  'CredentialsProviderError',
  'ExpiredToken',
  'InvalidAccessKeyId',
  'InvalidClientTokenId',
  'SignatureDoesNotMatch',
];

/** What came up, for the user, and whether it can pass. */
export interface Problem {
  message: string;
  canPass: boolean;
  /** Has more in it than the user should see, so is for the log. */
  isUnknown?: boolean;
}

/** Without the original message of a bucket, which can name accounts and roles. */
export function toProblem(error: unknown): Problem {
  const e = (error ?? {}) as Error & {
    code?: unknown;
    $metadata?: { httpStatusCode?: number };
  };
  if (e instanceof ExportFailure || e.name === 'RingLinkError') {
    return { message: e.message, canPass: false };
  }
  if (e.name === 'NotFoundError' || e.name === 'InputError') {
    return { message: e.message, canPass: false };
  }
  if (PASSING.includes(e.name)) {
    return { message: e.message, canPass: true };
  }
  if (READ_ONLY.includes(String(e.code))) {
    return {
      message: 'Backstage may not write to this file system',
      canPass: false,
      isUnknown: true,
    };
  }
  if (['ENOSPC', 'EDQUOT'].includes(String(e.code))) {
    return {
      message: 'The file system is full',
      canPass: true,
      isUnknown: true,
    };
  }
  const status = e.$metadata?.httpStatusCode ?? Number(e.code);
  if (e.name === 'NoSuchBucket' || status === 404) {
    return {
      message: 'The bucket does not exist',
      canPass: false,
      isUnknown: true,
    };
  }
  if (
    NO_ACCESS.includes(e.name) ||
    [401, 403].includes(status) ||
    /default credentials/i.test(e.message ?? '')
  ) {
    return {
      message:
        'Backstage may not write to this bucket. Its credentials need to be set up, or need more rights',
      canPass: false,
      isUnknown: true,
    };
  }
  return {
    message: 'The storage cannot be used right now',
    canPass: true,
    isUnknown: true,
  };
}
