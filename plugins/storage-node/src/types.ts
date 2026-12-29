import { GcsBucket } from '@beverts312/backstage-plugin-gcs-node';
import { S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import { StorageVendor } from '@beverts312/backstage-plugin-storage-common';

/** Which bucket to connect to. @public */
export interface StorageBucketTarget {
  vendor: StorageVendor;
  bucket: string;
  /** The AWS account that has the bucket. Needed for `aws`. */
  accountId?: string;
  region?: string;
}

/** A bucket on S3 or Cloud Storage. Both work the same. @public */
export type StorageBucket = S3Bucket | GcsBucket;

/**
 * Gets into any bucket that the backend's credentials allow. It doesn't check who
 * asks, so its users have to.
 *
 * @public
 */
export interface StorageService {
  /** The largest object that can be written, in bytes. */
  readonly maxUploadBytes: number;
  connect(target: StorageBucketTarget): Promise<StorageBucket>;
}
