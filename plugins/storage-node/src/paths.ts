import { InputError } from '@backstage/errors';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';

/** Throws for the path of a file that isn't valid, or could leave its folder. @public */
export function checkPath(path: string): void {
  if (typeof path !== 'string' || !isUsableKey(path)) {
    throw new InputError(
      `Invalid path ${JSON.stringify(
        path,
      )}: it must be in the store, with no empty, '.' or '..' part, control character or backslash, and at most 1024 bytes`,
    );
  }
}
