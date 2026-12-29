// Control characters and backslashes, as in the libraries for S3 and Cloud Storage.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;
const MAX_KEY_BYTES = 1024;

/**
 * Whether an object can be used by this name. Buckets can also have others, such as
 * `/a`, `a//b` or `a/../b`, which can be listed but not opened.
 *
 * @public
 */
export function isUsableKey(key: string): boolean {
  return (
    !FORBIDDEN.test(key) &&
    new TextEncoder().encode(key).length <= MAX_KEY_BYTES &&
    key.split('/').every(part => !['', '.', '..'].includes(part))
  );
}

/**
 * Whether a folder can be listed by this name. That is empty for the whole bucket, or
 * else ends in `/`.
 *
 * @public
 */
export function isUsableFolder(folder: string): boolean {
  return (
    folder === '' ||
    (folder.endsWith('/') &&
      isUsableKey(folder.slice(0, -1)) &&
      folder.trimStart() === folder)
  );
}
