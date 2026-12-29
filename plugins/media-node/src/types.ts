import { Readable } from 'stream';

/** @public */
export type MediaStoreType = 's3' | 'gcs' | 'file';

/** A file in a store. @public */
export interface MediaFileInfo {
  /** Where it is in the store, without a leading slash. */
  path: string;
  /** In bytes. */
  size: number;
  /**
   * Changes whenever the file does. In a folder it is made from the size and time,
   * so it misses a change that keeps both.
   */
  etag: string;
  updated: Date;
}

/** @public */
export interface MediaReadOptions {
  /** An inclusive byte range. */
  range?: { start: number; end: number };
}

/** @public */
export interface MediaPutOptions {
  /** Buckets keep this. A folder can't. */
  contentType: string;
  /**
   * Only writes if the file still has this `etag`, or with `null`, if there is none
   * yet. Otherwise it throws a `ConflictError`. The body has to be a `Buffer`.
   */
  ifMatch?: string | null;
}

/** @public */
export interface MediaListOptions {
  /** Where to list, without a slash at either end. Defaults to the whole store. */
  folder?: string;
  /** List the files at any depth, instead of one folder level. */
  recursive?: boolean;
  /**
   * The most entries in one page. A page can have fewer, or none, and still
   * have a next one, so go on until there is no `nextPageToken`.
   */
  maxResults?: number;
  pageToken?: string;
}

/** @public */
export interface MediaListResult {
  /** Without those that can't be read, because of their name. */
  files: MediaFileInfo[];
  /** The paths of the folders one level down. Empty for a recursive list. */
  folders: string[];
  nextPageToken?: string;
}

/** @public */
export interface MediaSignedReadUrlOptions {
  /** How long the URL works, in seconds. At most 7 days. */
  expiresIn: number;
  /** The Content-Type to answer with, instead of the stored one. */
  contentType?: string;
  /** Makes browsers save the file, under this name, and not show it. */
  download?: string;
}

/**
 * One of `media.stores`. Every path is checked, so it can't leave the store. It
 * does no access checks: whoever calls it has to check that the user may see the
 * asset.
 *
 * If the store can't be reached, everything here fails. It never looks empty.
 *
 * @public
 */
export interface MediaStore {
  readonly name: string;
  readonly type: MediaStoreType;
  /** The file's details, or undefined if there is no such file. */
  head(path: string): Promise<MediaFileInfo | undefined>;
  /** Streams a file. Rejects with `NotFoundError` if there is none. */
  read(path: string, options?: MediaReadOptions): Promise<Readable>;
  /** Lists one folder level, or all of them with `recursive`. */
  list(options?: MediaListOptions): Promise<MediaListResult>;
  /**
   * Writes a file, replacing any existing one. If it fails halfway, the store
   * stays as it was.
   */
  put(
    path: string,
    body: Buffer | Readable,
    options: MediaPutOptions,
  ): Promise<MediaFileInfo>;
  /**
   * Throws if nothing can be written, as in a folder that is mounted read-only. A bucket
   * only shows that on the first write, so this doesn't find it.
   */
  checkWritable(): Promise<void>;
  /**
   * A URL that reads a file straight from the bucket. A folder has none, so
   * stream the file with `read` there. Anyone who has the URL can use it until it
   * expires, so check access first and don't log it. It doesn't check that the file
   * exists.
   */
  signedReadUrl?(
    path: string,
    options: MediaSignedReadUrlOptions,
  ): Promise<string>;
}

/**
 * Access to the stores in `media.stores`.
 *
 * @public
 */
export interface MediaStoresService {
  /** Throws `NotFoundError` for a store that is not configured. */
  store(name: string): MediaStore;
  /** The names of the configured stores. */
  listStores(): string[];
}
