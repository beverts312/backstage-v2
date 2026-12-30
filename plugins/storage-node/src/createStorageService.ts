import { Config, ConfigReader } from '@backstage/config';
import {
  createGcsBucket,
  createInMemoryGcsService,
  GcsBucket,
} from '@beverts312/backstage-plugin-gcs-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { BucketUsage } from '@beverts312/backstage-plugin-storage-common';
import { AwsBuckets } from './AwsBuckets';
import { readStorageConfig } from './config';
import { createFilesystems } from './filesystems';
import { GoogleMetrics } from './googleUsage';
import { StorageBucket, StorageService } from './types';
import { toUsage } from './usage';

/**
 * Creates the service with the credentials in `storage`. Those are first used for the
 * first bucket.
 *
 * @public
 */
export function createStorageService(options: {
  config: Config;
}): StorageService {
  const { maxUploadBytes, aws, google, prices } = readStorageConfig(
    options.config,
  );
  const awsBuckets = new AwsBuckets(aws, maxUploadBytes);
  const googleMetrics = new GoogleMetrics(google.credentials);
  const googleBuckets = new Map<string, GcsBucket>();
  return {
    ...createFilesystems(options.config),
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
    async getUsage(target) {
      const { region, sizes } = await (target.vendor === 'aws'
        ? awsBuckets.getSizes(target)
        : googleMetrics.getSizes(target));
      return toUsage({
        vendor: target.vendor,
        region,
        sizes,
        overrides: prices,
      });
    },
  };
}

/**
 * A service that keeps objects in memory, for tests. Every bucket exists, and is empty
 * at first. What is in `usage`, by `<vendor>/<bucket>`, is what `getUsage` gives, as
 * providers don't report what was only just stored either. Only the file systems in
 * `storage.mounts` of the `config` are real folders.
 *
 * @public
 */
export function createInMemoryStorageService(
  options: {
    maxUploadBytes?: number;
    usage?: Record<string, BucketUsage>;
    config?: Config;
  } = {},
): StorageService {
  const { maxUploadBytes = 1024 * 1024, usage = {} } = options;
  const buckets = new Map<string, StorageBucket>();
  return {
    ...createFilesystems(options.config),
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
    async getUsage({ vendor, bucket }) {
      return usage[`${vendor}/${bucket}`] ?? { bytes: 0, classes: [] };
    },
  };
}
