import { GcsBucket } from '@beverts312/backstage-plugin-gcs-node';
import { S3Bucket } from '@beverts312/backstage-plugin-s3-node';
import {
  BucketUsage,
  FilesystemMount,
  StorageVendor,
} from '@beverts312/backstage-plugin-storage-common';
import { MountedFolder } from './MountedFolder';

/** Which bucket to connect to. @public */
export interface StorageBucketTarget {
  vendor: StorageVendor;
  bucket: string;
  /**
   * The AWS account or Google Cloud project that has the bucket. Always needed for
   * `aws`, and for `google` to get the usage.
   */
  accountId?: string;
  region?: string;
}

/** A bucket on S3 or Cloud Storage. Both work the same. @public */
export type StorageBucket = S3Bucket | GcsBucket;

/**
 * Gets into any bucket that the backend's credentials allow, and any file system in
 * `storage.mounts`. It doesn't check who
 * asks, so its users have to.
 *
 * @public
 */
export interface StorageService {
  /** The largest object that can be written, in bytes. */
  readonly maxUploadBytes: number;
  connect(target: StorageBucketTarget): Promise<StorageBucket>;
  /**
   * How large a bucket is, and about what that costs. From the provider's metrics, which
   * are updated once a day.
   */
  getUsage(target: StorageBucketTarget): Promise<BucketUsage>;
  /** Whether `storage.mounts` has any. If not, `openFilesystem` never gives one. */
  readonly hasFilesystems: boolean;
  /**
   * Opens a file system by where it is mounted, from `getFilesystemMounts`. Undefined if
   * none of these is this Backstage, at a path that `storage.mounts` allows.
   */
  openFilesystem(mounts: FilesystemMount[]): MountedFolder | undefined;
}
