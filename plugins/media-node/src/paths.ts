import { InputError } from '@backstage/errors';

// The same as for keys in s3-node and gcs-node.
const MAX_PATH_BYTES = 1024;
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;

/** Whether a path is one that a `MediaAsset` can have. */
export function isValidPath(path: string): boolean {
  return (
    typeof path === 'string' &&
    !FORBIDDEN.test(path) &&
    path.split('/').every(part => !['', '.', '..'].includes(part)) &&
    Buffer.byteLength(path) <= MAX_PATH_BYTES
  );
}

/** Throws for a path that isn't valid, or could leave the store. */
export function checkPath(path: string): void {
  if (!isValidPath(path)) {
    throw new InputError(
      `Invalid path ${JSON.stringify(
        path,
      )}: it must be in the store, with no empty, '.' or '..' part, control character or backslash, and at most ${MAX_PATH_BYTES} bytes`,
    );
  }
}
