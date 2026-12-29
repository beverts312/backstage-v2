import { InputError } from '@backstage/errors';

/** Neither S3 nor Cloud Storage signs for longer than 7 days. */
const MAX_SECONDS = 7 * 24 * 60 * 60;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface SignedReadOptions {
  expiresIn: number;
  contentType?: string;
  download?: string;
}

/** The headers a signed URL answers with, instead of the object's own. */
export interface SignedReadHeaders {
  contentType?: string;
  contentDisposition?: string;
}

function attachment(fileName: string): string {
  if (!fileName.trim() || CONTROL.test(fileName) || /[/\\]/.test(fileName)) {
    throw new InputError(
      'Invalid download: it must be a file name, without slashes or control characters',
    );
  }
  // For clients that don't know filename*, which has the real name.
  const ascii = fileName.replace(/[^\x20-\x7e]|["%]/g, '_');
  const encoded = encodeURIComponent(fileName.toWellFormed()).replace(
    /['()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Checks the options of `signedReadUrl`, and makes the headers from them. */
export function signedReadHeaders(
  options: SignedReadOptions,
): SignedReadHeaders {
  const { expiresIn, contentType, download } = options;
  if (
    !Number.isInteger(expiresIn) ||
    expiresIn < 1 ||
    expiresIn > MAX_SECONDS
  ) {
    throw new InputError(
      `Invalid expiresIn: it must be 1 to ${MAX_SECONDS} whole seconds, got ${expiresIn}`,
    );
  }
  if (
    contentType !== undefined &&
    (!contentType.includes('/') || CONTROL.test(contentType))
  ) {
    throw new InputError('Invalid contentType: it is not a MIME type');
  }
  return {
    ...(contentType !== undefined ? { contentType } : {}),
    ...(download !== undefined
      ? { contentDisposition: attachment(download) }
      : {}),
  };
}
