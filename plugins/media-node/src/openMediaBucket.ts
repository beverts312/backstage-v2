import { StorageService } from '@beverts312/backstage-plugin-storage-node';
import { BucketMediaStore } from './BucketMediaStore';
import { MediaBucketTarget, MediaStore } from './types';

/**
 * Opens a bucket as a media store, with the credentials in `storage`. For workers, which
 * get the target from `MediaStore.target`.
 *
 * @public
 */
export async function openMediaBucket(
  storage: StorageService,
  name: string,
  target: MediaBucketTarget,
): Promise<MediaStore> {
  const { path, ...bucketTarget } = target;
  const bucket = await storage.connect(bucketTarget);
  return new BucketMediaStore(
    name,
    target.vendor === 'aws' ? 's3' : 'gcs',
    path ? bucket.withPrefix(path) : bucket,
    target,
  );
}
