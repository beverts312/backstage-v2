/**
 * The buckets that Backstage puts files of assets in, as entity refs. Undefined if there
 * is none.
 *
 * @public
 */
export interface MediaStorageInfo {
  /** For the YAML of imported assets. */
  entityBucket?: string;
  thumbnailBucket?: string;
  /** For proxies, and all else that workflows make. */
  proxyBucket?: string;
}
