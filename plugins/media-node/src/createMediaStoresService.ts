import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { GcsService } from '@beverts312/backstage-plugin-gcs-node';
import { S3Service } from '@beverts312/backstage-plugin-s3-node';
import {
  MountedFolder,
  StorageService,
} from '@beverts312/backstage-plugin-storage-node';
import { BucketMediaStore } from './BucketMediaStore';
import { BucketStores, isBucketRef } from './BucketStores';
import { readMediaStoresConfig } from './config';
import { NO_SETTINGS } from './storeSettings';
import { MediaStore, MediaStoreSettings, MediaStoresService } from './types';

/**
 * Creates the service for the stores in `media.stores`. Throws if the config is
 * wrong, but not if a store can't be reached, as it may come back.
 *
 * Without `catalog`, there are no stores from the catalog.
 *
 * For tests, pass the in-memory services of `s3-node` and `gcs-node`.
 *
 * @public
 */
export function createMediaStoresService(options: {
  config: Config;
  s3: S3Service;
  gcs: GcsService;
  /** For the buckets in `media.buckets.locations`, and file systems in `storage.mounts`. */
  catalog?: {
    auth: AuthService;
    catalog: CatalogService;
    storage: StorageService;
  };
  logger?: LoggerService;
}): MediaStoresService {
  const { config, s3, gcs, catalog, logger } = options;
  const configured = readMediaStoresConfig(config);
  const settings = new Map(
    configured.map(
      ({ name, thumbnails, proxies }): [string, MediaStoreSettings] => [
        name,
        {
          ...NO_SETTINGS,
          ...(thumbnails && { thumbnails }),
          ...(proxies && { proxies }),
        },
      ],
    ),
  );
  const stores = new Map<string, MediaStore>(
    configured.map(store => {
      const { name, type } = store;
      if (type === 'file') {
        return [name, new MountedFolder(name, store.root)];
      }
      const bucket = (type === 's3' ? s3 : gcs).bucket(store.bucket);
      return [name, new BucketMediaStore(name, type, bucket)];
    }),
  );
  const names = [...stores.keys()];
  const buckets =
    catalog && new BucketStores({ ...catalog, config, taken: names, logger });
  logger?.info(
    `${
      names.length
        ? `Media stores enabled: ${names.join(', ')}`
        : 'No media stores are configured in media.stores'
    }${buckets?.isOn ? '. More can come from the catalog' : ''}`,
  );
  return {
    async store(name) {
      const store = stores.get(name) ?? (await buckets?.find(name));
      if (!store) {
        throw new NotFoundError(
          isBucketRef(name)
            ? `There is no bucket ${name} in the catalog that is from one of media.buckets.locations, and no file system that is in storage.mounts`
            : `Store ${name} is not in media.stores${
                buckets?.isOn ? ', nor a bucket in the catalog' : ''
              }`,
        );
      }
      return store;
    },
    listStores: async () => [...names, ...((await buckets?.list()) ?? [])],
    listFilesystems: async () => (await buckets?.listFilesystems()) ?? [],
    getSettings: async name =>
      // Those in the app config go first here too.
      settings.get(name) ?? (await buckets?.getSettings(name)) ?? NO_SETTINGS,
    async listOutputPlaces() {
      const all = [
        ...settings.values(),
        ...((await buckets?.listSettings()) ?? []),
      ].flatMap(({ thumbnails, proxies }) => [thumbnails, proxies]);
      return all.flatMap(place => (place && 'bucket' in place ? [place] : []));
    },
  };
}
