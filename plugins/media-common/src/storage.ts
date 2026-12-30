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

/** What is known of the files of media assets in one storage location. @public */
export interface MediaLocationUsage {
  /** Different for each location, and the same each time. */
  id: string;
  /** What to call it: the name of the bucket, or that of the store for others. */
  name: string;
  /** The entity ref, if it is in the catalog and the user may see it. */
  ref?: string;
  /** Undefined if it isn't known, such as when the store is gone. */
  type?: 's3' | 'gcs' | 'file';
  /** A file that several assets have counts once. */
  files: number;
  /** Of those with a known size. */
  bytes: number;
  /** How many of the files have no size in the catalog. */
  unsizedFiles: number;
  /**
   * About what storing `bytes` for a month costs, in USD. Not there for a folder, if the
   * price isn't known, or if the user may not see costs.
   */
  monthlyCost?: number;
}

/**
 * How much the media assets that the user may see have in each storage location. Other
 * files there don't count.
 *
 * @public
 */
export interface MediaStorageUsage {
  /** The largest first. Without those that have no files of assets. */
  locations: MediaLocationUsage[];
  /** Whether the user may see costs. */
  hasCosts: boolean;
}
