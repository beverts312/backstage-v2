import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { GcsService } from '@beverts312/backstage-plugin-gcs-node';
import { S3Service } from '@beverts312/backstage-plugin-s3-node';
import { BucketMediaStore } from './BucketMediaStore';
import { readMediaStoresConfig } from './config';
import { FileMediaStore } from './FileMediaStore';
import { MediaStore, MediaStoresService } from './types';

/**
 * Creates the service for the stores in `media.stores`. Throws if the config is
 * wrong, but not if a store can't be reached, as it may come back.
 *
 * For tests, pass the in-memory services of `s3-node` and `gcs-node`.
 *
 * @public
 */
export function createMediaStoresService(options: {
  config: Config;
  s3: S3Service;
  gcs: GcsService;
  logger?: LoggerService;
}): MediaStoresService {
  const { config, s3, gcs, logger } = options;
  const stores = new Map<string, MediaStore>(
    readMediaStoresConfig(config).map(store => {
      const { name, type } = store;
      if (type === 'file') {
        return [name, new FileMediaStore(name, store.root)];
      }
      const bucket = (type === 's3' ? s3 : gcs).bucket(store.bucket);
      return [name, new BucketMediaStore(name, type, bucket)];
    }),
  );
  const names = [...stores.keys()];
  logger?.info(
    names.length
      ? `Media stores enabled: ${names.join(', ')}`
      : 'No media stores are configured in media.stores',
  );
  return {
    store(name) {
      const store = stores.get(name);
      if (!store) {
        throw new NotFoundError(
          `Store ${name} is not configured in media.stores`,
        );
      }
      return store;
    },
    listStores: () => [...names],
  };
}
