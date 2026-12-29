import { Config, ConfigReader } from '@backstage/config';
import {
  createGcsBucket,
  createInMemoryGcsService,
  GcsBucket,
} from '@beverts312/backstage-plugin-gcs-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { AwsBuckets } from './AwsBuckets';
import { readStorageConfig } from './config';
import { StorageBucket, StorageService } from './types';

/**
 * Creates the service with the credentials in `storage`. Those are first used for the
 * first bucket.
 *
 * @public
 */
export function createStorageService(options: {
  config: Config;
}): StorageService {
  const { maxUploadBytes, aws, google } = readStorageConfig(options.config);
  const awsBuckets = new AwsBuckets(aws, maxUploadBytes);
  const googleBuckets = new Map<string, GcsBucket>();
  return {
    maxUploadBytes,
    async connect(target) {
      if (target.vendor === 'aws') {
        return awsBuckets.connect(target);
      }
      const name = target.bucket;
      const bucket =
        googleBuckets.get(name) ??
        createGcsBucket({ ...google, name, maxBytes: maxUploadBytes });
      googleBuckets.set(name, bucket);
      return bucket;
    },
  };
}

/**
 * A service that keeps objects in memory, for tests. Every bucket exists, and is empty
 * at first.
 *
 * @public
 */
export function createInMemoryStorageService(
  options: { maxUploadBytes?: number } = {},
): StorageService {
  const { maxUploadBytes = 1024 * 1024 } = options;
  const buckets = new Map<string, StorageBucket>();
  return {
    maxUploadBytes,
    async connect({ vendor, bucket: name }) {
      const id = `${vendor}/${name}`;
      let bucket = buckets.get(id);
      if (!bucket) {
        const settings = { buckets: [{ name, maxBytes: maxUploadBytes }] };
        bucket =
          vendor === 'aws'
            ? createInMemoryS3Service({
                config: new ConfigReader({ s3: settings }),
              }).bucket(name)
            : createInMemoryGcsService({
                config: new ConfigReader({ gcs: settings }),
              }).bucket(name);
        buckets.set(id, bucket);
      }
      return bucket;
    },
  };
}
