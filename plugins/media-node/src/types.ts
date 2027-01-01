import { StorageBucketTarget } from '@beverts312/backstage-plugin-storage-node';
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
   * yet. Otherwise it throws a `ConflictError`.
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

/** A folder in a bucket, or all of it. */
export interface MediaBucketTarget extends StorageBucketTarget {
  /** Without a slash at either end. */
  path?: string;
}

/**
 * A place with media files, from `media.stores` or a bucket in the catalog. Every path is
 * checked, so it can't leave the store. It does no access checks: whoever calls it has to
 * check that the user may see the asset.
 *
 * If the store can't be reached, everything here fails. It never looks empty.
 *
 * @public
 */
export interface MediaStore {
  readonly name: string;
  readonly type: MediaStoreType;
  /**
   * Whether people can read its files without access to an asset, such as in a public
   * bucket. Only a bucket that is used by its entity ref can be.
   */
  readonly isPublic?: boolean;
  /** The absolute path of a folder, to tell whether two are the same. Not for users. */
  readonly root?: string;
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

/** Where to put what workflows make: a folder in a bucket of the catalog. @public */
export type MediaOutputPlace =
  | {
      /** The full entity ref of the bucket, which may not be there. */
      bucket: string;
      /** Without a slash at either end. Empty for all of the bucket. */
      path: string;
    }
  /** What is wrong with the setting. Then nothing may go to another place instead. */
  | { problem: string };

/** What a storage location has of its own, instead of what the app config says. @public */
export interface MediaStoreSettings {
  /** Whether workflows are automatic for its files, by ID. Without those it doesn't name. */
  workflows: Record<string, boolean>;
  /**
   * Whether none of the others is automatic, whatever the app config says, as there is a
   * mistake in the settings and it isn't clear which workflow it is about.
   */
  hasNoAutomatic?: boolean;
  /** Where thumbnails of its files go, if not where `media.defaults` says. */
  thumbnails?: MediaOutputPlace;
  /** Where all else goes that workflows make of its files, such as proxies. */
  proxies?: MediaOutputPlace;
}

/**
 * Access to the stores in `media.stores`, and to the buckets in the catalog that are from
 * `media.buckets.locations`: by their entity ref, or by the name in their `spec.media`.
 * File systems in the catalog that `storage.mounts` has are there by their entity ref too.
 *
 * @public
 */
export interface MediaStoresService {
  /**
   * Rejects with `NotFoundError` for a store that there isn't, and with
   * `ServiceUnavailableError` if the catalog hasn't said yet which ones it has.
   */
  store(name: string): Promise<MediaStore>;
  /** The names of all stores, without those that only have an entity ref. */
  listStores(): Promise<string[]>;
  /**
   * The entity refs of the file systems in the catalog that this Backstage mounts, whether
   * or not they can be reached right now.
   */
  listFilesystems(): Promise<string[]>;
  /**
   * The settings in `spec.media` of a bucket or file system, by its entity ref or the name of
   * its store. They only count if its entity is from `media.buckets.locations`. Those of a
   * store in `media.stores` are there. Empty for all others, also if there is no such store.
   */
  getSettings(store: string): Promise<MediaStoreSettings>;
  /** The places that the settings of any store name for what workflows make. */
  listOutputPlaces(): Promise<Array<{ bucket: string; path: string }>>;
}
