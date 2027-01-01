import { Readable } from 'stream';

/** What Cloud Storage knows about an object. Keys are relative to the handle's prefix. @public */
export interface GcsObjectInfo {
  key: string;
  size: number;
  contentType: string;
  /** Changes whenever the object's bytes change. */
  etag: string;
  updated: Date;
  cacheControl?: string;
  metadata: Record<string, string>;
}

/** @public */
export interface GcsPutOptions {
  contentType: string;
  cacheControl?: string;
  metadata?: Record<string, string>;
  /**
   * Only writes if the object still has this `etag`, or with `null`, if there is none
   * yet. Otherwise it throws a `ConflictError`.
   */
  ifMatch?: string | null;
}

/** @public */
export interface GcsDeleteOptions {
  /**
   * Only deletes the object if it still has this `etag`. Otherwise, also if it is gone,
   * it throws a `ConflictError`.
   */
  ifMatch?: string;
}

/** @public */
export interface GcsReadOptions {
  /** An inclusive byte range. */
  range?: { start: number; end: number };
}

/** @public */
export interface GcsSignedReadUrlOptions {
  /** How long the URL works, in seconds. At most 7 days. */
  expiresIn: number;
  /** The Content-Type to answer with, instead of the object's own. */
  contentType?: string;
  /** Makes browsers save the object, under this file name, and not show it. */
  download?: string;
}

/** @public */
export interface GcsListOptions {
  /** A folder below the handle's prefix. */
  prefix?: string;
  /**
   * List the objects in every folder below the prefix too, instead of one
   * folder level. `prefixes` is then empty. An object that can't be read
   * through the handle, because its name fails the key checks, is left out.
   */
  recursive?: boolean;
  /**
   * The most entries in one page. A page can have fewer, or none, and still
   * have a next one, so go on until there is no `nextPageToken`.
   */
  maxResults?: number;
  pageToken?: string;
}

/** @public */
export interface GcsListResult {
  objects: GcsObjectInfo[];
  /**
   * The folders directly below the listed prefix, each ending in `/`. Empty
   * for a recursive list.
   */
  prefixes: string[];
  nextPageToken?: string;
}

/**
 * A configured bucket, confined to a prefix. Every key is checked: it cannot
 * climb out of the prefix, whatever a caller passes in.
 *
 * @public
 */
export interface GcsBucket {
  readonly name: string;
  /** The folder every key lives in: empty, or ending in `/`. */
  readonly prefix: string;
  /** The same bucket, confined to a folder below this one. */
  withPrefix(prefix: string): GcsBucket;
  /**
   * Writes an object, replacing any existing one. Throws `InputError` for a
   * content type the bucket does not allow and `ObjectTooLargeError` above
   * the bucket's `maxBytes`; a stream is cut off and nothing is stored.
   */
  put(
    key: string,
    body: Buffer | Readable,
    options: GcsPutOptions,
  ): Promise<GcsObjectInfo>;
  /** The object's details, or undefined if there is no such object. */
  head(key: string): Promise<GcsObjectInfo | undefined>;
  /** All of an object's bytes. Throws `NotFoundError` if there are none. */
  download(key: string): Promise<Buffer>;
  /**
   * Streams an object. A missing object makes the stream fail with
   * `NotFoundError`, so call `head` first if you need to know up front.
   */
  read(key: string, options?: GcsReadOptions): Promise<Readable>;
  /**
   * A URL that reads an object straight from Cloud Storage, whole or by range. Anyone
   * who has it can use it until it expires, so check access first and don't log
   * it. It doesn't check that the object exists.
   */
  signedReadUrl(key: string, options: GcsSignedReadUrlOptions): Promise<string>;
  /** Deletes an object. Without `ifMatch`, deleting a missing object is not an error. */
  delete(key: string, options?: GcsDeleteOptions): Promise<void>;
  /** Lists one folder level, or all of them with `recursive`. */
  list(options?: GcsListOptions): Promise<GcsListResult>;
}

/**
 * Access to the buckets in `gcs.buckets`.
 *
 * @public
 */
export interface GcsService {
  /** Throws `NotFoundError` for a bucket that is not configured. */
  bucket(name: string): GcsBucket;
  /** The names of the configured buckets. */
  listBuckets(): string[];
}

/** The part of `@google-cloud/storage` that the service uses. @internal */
export interface StorageFileLike {
  save(
    data: Buffer,
    options: {
      resumable: boolean;
      contentType: string;
      metadata?: Record<string, unknown>;
      /** Fails with code 412 for another generation. 0 is for no object. */
      preconditionOpts?: { ifGenerationMatch: string | number };
    },
  ): Promise<void>;
  createWriteStream(options: {
    resumable: boolean;
    contentType: string;
    metadata?: Record<string, unknown>;
    preconditionOpts?: { ifGenerationMatch: string | number };
  }): NodeJS.WritableStream;
  createReadStream(options?: {
    start?: number;
    end?: number;
    validation?: boolean | 'crc32c' | 'md5';
  }): Readable;
  getMetadata(): Promise<[Record<string, unknown>, unknown?]>;
  download(): Promise<[Buffer]>;
  getSignedUrl(options: {
    version: 'v4';
    action: 'read';
    /** In milliseconds since the epoch. */
    accessibleAt: number;
    expires: number;
    responseType?: string;
    responseDisposition?: string;
  }): Promise<[string]>;
  delete(options?: {
    ignoreNotFound?: boolean;
    /** Fails with code 412 for another generation. */
    ifGenerationMatch?: string;
  }): Promise<unknown>;
  metadata?: Record<string, unknown>;
}

/** @internal */
export interface StorageBucketLike {
  file(name: string): StorageFileLike;
  getFiles(options: {
    prefix: string;
    /** Without it, objects at any depth are listed. */
    delimiter?: string;
    autoPaginate: false;
    maxResults?: number;
    pageToken?: string;
  }): Promise<
    [StorageFileLike[], { pageToken?: string } | null, { prefixes?: string[] }?]
  >;
}

/** @internal */
export interface StorageLike {
  bucket(name: string): StorageBucketLike;
}
