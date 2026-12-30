/** A file system in the catalog that Backstage mounts. @public */
export interface MediaFilesystemInfo {
  /** Its entity ref. */
  ref: string;
  /** Whether it can be read right now. */
  isAvailable: boolean;
}

/**
 * The buckets that Backstage puts files of assets in, as entity refs. Undefined if there
 * is none. Also the file systems that files can be imported from.
 *
 * @public
 */
export interface MediaStorageInfo {
  /** For the YAML of imported assets. */
  entityBucket?: string;
  thumbnailBucket?: string;
  /** For proxies, and all else that workflows make. */
  proxyBucket?: string;
  /** Undefined if there are none. */
  fileSystems?: MediaFilesystemInfo[];
}
