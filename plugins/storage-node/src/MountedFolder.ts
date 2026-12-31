import {
  ConflictError,
  InputError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { randomUUID } from 'crypto';
import { BigIntStats, constants, createWriteStream } from 'fs';
import {
  access,
  link,
  lstat,
  mkdir,
  open,
  opendir,
  readdir,
  rename,
  rm,
  stat,
} from 'fs/promises';
import { join, relative } from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Lock } from './Lock';
import { checkPath } from './paths';

/** A file in a folder. @public */
export interface FolderFile {
  /** Where it is in the folder, without a leading slash. */
  path: string;
  /** In bytes. */
  size: number;
  /** Made from the size and time, so it misses a change that keeps both. */
  etag: string;
  updated: Date;
}

/** @public */
export interface FolderList {
  /** Without those that can't be read, because of their name. */
  files: FolderFile[];
  /** The paths of the folders one level down. Empty for a recursive list. */
  folders: string[];
  nextPageToken?: string;
}

const DEFAULT_PAGE = 1000;
/** Files that are still being written. A crash can leave one behind. */
const TEMPORARY = '.media-store-tmp';

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code;

/** Gives undefined, instead of an error, for what isn't there. */
async function ifExists<T>(promise: Promise<T>): Promise<T | undefined> {
  try {
    return await promise;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(codeOf(error) ?? '')) {
      return undefined;
    }
    throw error;
  }
}

function toInfo(path: string, stats: BigIntStats): FolderFile {
  return {
    path,
    size: Number(stats.size),
    // temporal/media-worker makes the same, to tell whether it has the same file.
    etag: `${stats.mtimeNs.toString(16)}-${stats.size.toString(16)}`,
    updated: new Date(Number(stats.mtimeMs)),
  };
}

/**
 * A folder that is mounted to the backend, such as a share of a NAS. It fails, and never
 * looks empty, while nothing is mounted. It does no access checks.
 *
 * Symlinks below the root are treated as if they aren't
 * there, whether they stay inside it or not. The root itself can be one.
 *
 * @public
 */
export class MountedFolder {
  readonly type = 'file';
  private readonly lock = new Lock();

  constructor(
    readonly name: string,
    /** The absolute path of it. Not for users. */ readonly root: string,
  ) {}

  async head(path: string): Promise<FolderFile | undefined> {
    checkPath(path);
    const stats = await this.find(path);
    if (!stats?.isFile()) {
      await this.checkRoot();
      return undefined;
    }
    return toInfo(path, stats);
  }

  async read(
    path: string,
    options?: { range?: { start: number; end: number } },
  ): Promise<Readable> {
    checkPath(path);
    const stats = await this.find(path);
    const file = stats?.isFile()
      ? await ifExists(
          open(
            join(this.root, path),
            // eslint-disable-next-line no-bitwise
            constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
          ),
        )
      : undefined;
    try {
      // If they differ, something on the way was replaced, maybe by a symlink.
      const opened = await file?.stat({ bigint: true });
      if (file && opened?.ino === stats?.ino && opened?.dev === stats?.dev) {
        const { start, end } = options?.range ?? {};
        return file.createReadStream({ start, end });
      }
    } catch (error) {
      await file?.close();
      throw error;
    }
    await file?.close();
    await this.checkRoot();
    throw new NotFoundError(`File ${path} not found in store ${this.name}`);
  }

  async list(
    options: {
      /** Without a slash at either end. Defaults to all of it. */
      folder?: string;
      recursive?: boolean;
      maxResults?: number;
      pageToken?: string;
    } = {},
  ): Promise<FolderList> {
    const { folder, recursive = false, pageToken } = options;
    const maxResults = options.maxResults ?? DEFAULT_PAGE;
    if (folder !== undefined) {
      checkPath(folder);
    }
    if (!Number.isInteger(maxResults) || maxResults < 1) {
      throw new InputError('Invalid maxResults: it must be a positive integer');
    }
    const before = await this.checkRoot();
    const result: FolderList = { files: [], folders: [] };
    let last: string | undefined;
    if (!folder || (await this.find(folder))?.isDirectory()) {
      for await (const path of this.walk(folder ?? '', recursive, pageToken)) {
        if (result.files.length + result.folders.length === maxResults) {
          result.nextPageToken = last;
          break;
        }
        if (path.endsWith('/')) {
          result.folders.push(path.slice(0, -1));
        } else {
          const stats = await ifExists(
            lstat(join(this.root, path), { bigint: true }),
          );
          if (!stats?.isFile()) {
            continue; // It has just gone.
          }
          result.files.push(toInfo(path, stats));
        }
        last = path;
      }
    }
    // If the disk went away meanwhile, files are missing from the list.
    const after = await this.checkRoot();
    if (before.dev !== after.dev || before.ino !== after.ino) {
      throw this.unavailable('it changed while it was read');
    }
    return result;
  }

  /**
   * Puts a new file at `target` in one step that fails if there is one, also from another
   * process. Gives false on disks without hard links, such as some network ones.
   */
  private async createLink(from: string, target: string): Promise<boolean> {
    try {
      await link(from, target);
      return true;
    } catch (error) {
      if (codeOf(error) === 'EEXIST') {
        throw new ConflictError(
          `File ${relative(this.root, target)} in store ${
            this.name
          } has changed`,
        );
      }
      return false;
    }
  }

  async put(
    path: string,
    body: Buffer | Readable,
    options: {
      /** Not kept, as a folder can't. */
      contentType: string;
      /** As in buckets: the `etag` it still has to have, or `null` for a new file. */
      ifMatch?: string | null;
    },
  ): Promise<FolderFile> {
    checkPath(path);
    if (!options.contentType?.trim()) {
      throw new InputError('A content type is required to store a file');
    }
    const { ifMatch } = options;
    await this.checkRoot();
    let folder = this.root;
    for (const part of path.split('/').slice(0, -1)) {
      folder = join(folder, part);
      await mkdir(folder).catch(error => {
        if (codeOf(error) !== 'EEXIST') {
          throw error;
        }
      });
      if (!(await lstat(folder)).isDirectory()) {
        throw new InputError(
          `Can't write ${path} in store ${this.name}: ${part} is not a folder`,
        );
      }
    }
    const target = join(this.root, path);
    if ((await ifExists(lstat(target)))?.isDirectory()) {
      throw new InputError(
        `Can't write ${path} in store ${this.name}: it is a folder`,
      );
    }
    // Nobody sees half a file, as the rename is one step.
    const temporary = join(folder, `.${randomUUID()}${TEMPORARY}`);
    let written: BigIntStats;
    try {
      await pipeline(
        Buffer.isBuffer(body) ? Readable.from([body]) : body,
        createWriteStream(temporary, { flags: 'wx', flush: true }),
      );
      written = await stat(temporary, { bigint: true });
      await this.lock.run(path, async () => {
        if (ifMatch !== undefined) {
          const current = await ifExists(lstat(target, { bigint: true }));
          if ((current ? toInfo(path, current).etag : null) !== ifMatch) {
            throw new ConflictError(
              `File ${path} in store ${this.name} has changed`,
            );
          }
        }
        if (ifMatch === null && (await this.createLink(temporary, target))) {
          await rm(temporary, { force: true });
          return;
        }
        await rename(temporary, target);
      });
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    return toInfo(path, written);
  }

  async checkWritable(): Promise<void> {
    try {
      // eslint-disable-next-line no-bitwise
      await access(this.root, constants.W_OK | constants.X_OK);
    } catch (error) {
      if (['EROFS', 'EACCES', 'EPERM'].includes(codeOf(error) ?? '')) {
        throw new InputError(`Store ${this.name} is read-only`);
      }
      throw this.unavailable(codeOf(error) ?? 'unknown error');
    }
  }

  /** What is at a path, or undefined if it is not there or behind a symlink. */
  private async find(path: string): Promise<BigIntStats | undefined> {
    let current = this.root;
    let stats: BigIntStats | undefined;
    for (const part of path.split('/')) {
      current = join(current, part);
      stats = await ifExists(lstat(current, { bigint: true }));
      if (!stats || stats.isSymbolicLink()) {
        return undefined;
      }
    }
    return stats;
  }

  /**
   * Gives the paths in a folder after `pageToken`, in the order of their bytes, as
   * buckets do. Folders end in a slash.
   */
  private async *walk(
    folder: string,
    recursive: boolean,
    pageToken: string | undefined,
  ): AsyncGenerator<string> {
    const after = pageToken === undefined ? undefined : Buffer.from(pageToken);
    const entries =
      (await ifExists(
        readdir(join(this.root, folder), { withFileTypes: true }),
      )) ?? [];
    const paths = entries
      .filter(e => !e.name.endsWith(TEMPORARY))
      .map(e => ({
        entry: e,
        path: folder ? `${folder}/${e.name}` : e.name,
      }))
      .filter(
        ({ entry, path }) =>
          (entry.isFile() || entry.isDirectory()) && isUsableKey(path),
      )
      .map(({ entry, path }) => (entry.isDirectory() ? `${path}/` : path))
      .map(path => ({ path, bytes: Buffer.from(path) }))
      .sort((a, b) => Buffer.compare(a.bytes, b.bytes));
    for (const { path, bytes } of paths) {
      const isAfter = !after || Buffer.compare(bytes, after) > 0;
      if (!recursive || !path.endsWith('/')) {
        if (isAfter) {
          yield path;
        }
      } else if (isAfter || pageToken!.startsWith(path)) {
        yield* this.walk(path.slice(0, -1), recursive, pageToken);
      }
    }
  }

  /**
   * Throws if the root is missing or empty. A disk that isn't mounted often leaves
   * an empty folder. Every file would seem to be gone, or a write go to the wrong
   * disk.
   */
  private async checkRoot(): Promise<BigIntStats> {
    try {
      const stats = await stat(this.root, { bigint: true });
      const directory = await opendir(this.root);
      try {
        if (await directory.read()) {
          return stats;
        }
      } finally {
        await directory.close();
      }
    } catch (error) {
      throw this.unavailable(codeOf(error) ?? 'unknown error');
    }
    throw this.unavailable(
      'its root is empty, so it may not be mounted. For a new store, put any file in it first',
    );
  }

  private unavailable(reason: string): Error {
    return new ServiceUnavailableError(
      `Store ${this.name} is not available: ${reason}`,
    );
  }
}
