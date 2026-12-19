import { InputError } from '@backstage/errors';

const MAX_KEY_BYTES = 1024;
// Control characters and backslashes have no place in an object name.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;

function checkSegments(value: string, segments: string[], what: string) {
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new InputError(
        `Invalid ${what} '${value}': it has an empty, '.' or '..' segment`,
      );
    }
  }
  if (FORBIDDEN.test(value)) {
    throw new InputError(
      `Invalid ${what} '${value}': it has a control character or backslash`,
    );
  }
}

/** A folder name: empty, or without a leading slash and ending in one. */
export function normalizePrefix(prefix: string): string {
  const trimmed = prefix.trim().replace(/^\/+/, '');
  if (trimmed === '') {
    return '';
  }
  const bare = trimmed.replace(/\/+$/, '');
  checkSegments(prefix, bare.split('/'), 'prefix');
  return `${bare}/`;
}

/** An object name, without a leading slash. */
export function normalizeKey(key: string): string {
  if (typeof key !== 'string') {
    throw new InputError('Invalid key: it must be a string');
  }
  const trimmed = key.replace(/^\/+/, '');
  if (trimmed === '') {
    throw new InputError('Invalid key: it is empty');
  }
  checkSegments(key, trimmed.split('/'), 'key');
  if (Buffer.byteLength(trimmed) > MAX_KEY_BYTES) {
    throw new InputError(`Invalid key: it is over ${MAX_KEY_BYTES} bytes`);
  }
  return trimmed;
}
