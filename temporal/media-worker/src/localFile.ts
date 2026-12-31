import { type BigIntStats, constants } from 'node:fs';
import { access, lstat, open, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { MediaError } from './ffmpeg';

/** Has to be the same as in MountedFolder of storage-node, with the quotes of the header. */
const etagOf = ({ mtimeNs, size }: BigIntStats) =>
  `"${mtimeNs.toString(16)}-${size.toString(16)}"`;

/**
 * Finds a file of Backstage on this machine. Gives undefined if it isn't there, can't be
 * read, or isn't the same one. Like Backstage, it doesn't follow symlinks in the folder.
 */
export async function findLocal(
  folder: string,
  path: string,
  etag: string,
): Promise<string | undefined> {
  try {
    const full = join(await realpath(folder), path);
    if ((await realpath(full)) !== full) {
      return undefined;
    }
    const stats = await lstat(full, { bigint: true });
    if (!stats.isFile() || etagOf(stats) !== etag) {
      return undefined;
    }
    await access(full, constants.R_OK);
    return full;
  } catch {
    return undefined;
  }
}

/** Reads all of a file, or a range of it, which includes both ends. */
export async function readLocal(
  path: string,
  etag: string,
  range?: { start: number; end: number },
): Promise<Readable> {
  const file = await open(
    path,
    // eslint-disable-next-line no-bitwise
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    if (etagOf(await file.stat({ bigint: true })) !== etag) {
      throw new MediaError('The file has changed in the meantime');
    }
    return file.createReadStream({ ...range });
  } catch (error) {
    await file.close();
    throw error;
  }
}
