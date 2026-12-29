import { Readable } from 'stream';

/** What S3 knows about an object. Keys are relative to the handle's prefix. @public */
export interface S3ObjectInfo {
  key: string;
  size: number;
  contentType: string;
  /** Changes whenever the object's bytes change. Without quotes. */
  etag: string;
  updated: Date;
  cacheControl?: string;
  metadata: Record<string, string>;
}

/**
 * An object in a listing. S3 lists no content type or metadata; call `head`
 * for those.
 *
 * @public
 */
export type S3ObjectSummary = Pick<
  S3ObjectInfo,
  'key' | 'size' | 'etag' | 'updated'
>;

/** @public */
export interface S3PutOptions {
  contentType: string;
  cacheControl?: string;
  /** User metadata. S3 stores the names in lower case. */
  metadata?: Record<string, string>;
  /**
   * Only writes if the object still has this `etag`, or with `null`, if there is none
   * yet. Otherwise it throws a `ConflictError`. The body has to be a `Buffer`.
   */
  ifMatch?: string | null;
}

/** @public */
export interface S3ReadOptions {
  /** An inclusive byte range. */
  range?: { start: number; end: number };
}

/** @public */
export interface S3SignedReadUrlOptions {
  /** How long the URL works, in seconds. At most 7 days. */
  expiresIn: number;
  /** The Content-Type to answer with, instead of the object's own. */
  contentType?: string;
  /** Makes browsers save the object, under this file name, and not show it. */
  download?: string;
}

/** @public */
export interface S3ListOptions {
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
export interface S3ListResult {
  objects: S3ObjectSummary[];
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
export interface S3Bucket {
  readonly name: string;
  /** The folder every key lives in: empty, or ending in `/`. */
  readonly prefix: string;
  /** The same bucket, confined to a folder below this one. */
  withPrefix(prefix: string): S3Bucket;
  /**
   * Writes an object, replacing any existing one. Throws `InputError` for a
   * content type the bucket does not allow and `ObjectTooLargeError` above
   * the bucket's `maxBytes`; a stream is cut off and nothing is stored.
   */
  put(
    key: string,
    body: Buffer | Readable,
    options: S3PutOptions,
  ): Promise<S3ObjectInfo>;
  /** The object's details, or undefined if there is no such object. */
  head(key: string): Promise<S3ObjectInfo | undefined>;
  /** All of an object's bytes. Throws `NotFoundError` if there are none. */
  download(key: string): Promise<Buffer>;
  /** Streams an object. Rejects with `NotFoundError` if there is none. */
  read(key: string, options?: S3ReadOptions): Promise<Readable>;
  /**
   * A URL that reads an object straight from S3, whole or by range. Anyone
   * who has it can use it until it expires, so check access first and don't log
   * it. It doesn't check that the object exists.
   */
  signedReadUrl(key: string, options: S3SignedReadUrlOptions): Promise<string>;
  /** Deletes an object. Deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
  /** Lists one folder level, or all of them with `recursive`. */
  list(options?: S3ListOptions): Promise<S3ListResult>;
}

/**
 * Access to the buckets in `s3.buckets`.
 *
 * @public
 */
export interface S3Service {
  /** Throws `NotFoundError` for a bucket that is not configured. */
  bucket(name: string): S3Bucket;
  /** The names of the configured buckets. */
  listBuckets(): string[];
}

/** The object details the service reads. @internal */
export interface ObjectHead {
  size: number;
  contentType?: string;
  etag?: string;
  lastModified?: Date;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

/**
 * The part of S3 that the service uses. A missing object is an error whose
 * `name` is `NotFound` or `NoSuchKey`, or whose HTTP status is 404.
 *
 * @internal
 */
export interface S3ClientLike {
  putObject(input: {
    bucket: string;
    key: string;
    body: Buffer | Readable;
    contentType: string;
    cacheControl?: string;
    metadata?: Record<string, string>;
    /**
     * The ETag that the object must have, or `null` for none. If it isn't so, the error
     * has the HTTP status 412.
     */
    ifMatch?: string | null;
  }): Promise<void>;
  headObject(input: { bucket: string; key: string }): Promise<ObjectHead>;
  getObject(input: {
    bucket: string;
    key: string;
    range?: { start: number; end: number };
  }): Promise<Readable>;
  /** Only signs; it sends no request. */
  signGetObject(input: {
    bucket: string;
    key: string;
    expiresIn: number;
    contentType?: string;
    contentDisposition?: string;
  }): Promise<string>;
  deleteObject(input: { bucket: string; key: string }): Promise<void>;
  listObjects(input: {
    bucket: string;
    prefix: string;
    /** Without it, objects at any depth are listed. */
    delimiter?: string;
    maxKeys?: number;
    continuationToken?: string;
  }): Promise<{
    objects: Array<{
      key: string;
      size: number;
      etag?: string;
      lastModified?: Date;
    }>;
    prefixes: string[];
    nextContinuationToken?: string;
  }>;
}
