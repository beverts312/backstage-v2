import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';
import { s3ServiceRef } from '@beverts312/backstage-plugin-s3-node';
import { storageServiceRef } from '@beverts312/backstage-plugin-storage-node';
import { createMediaStoresService } from './createMediaStoresService';
import { MediaStoresService } from './types';

/**
 * The stores with the files of media assets. Backend plugins list it in `deps`;
 * it needs no setup beyond `media.stores` and `media.buckets` in config.
 *
 * @public
 */
export const mediaStoresServiceRef = createServiceRef<MediaStoresService>({
  id: 'media.stores',
  scope: 'plugin',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: {
        config: coreServices.rootConfig,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        logger: coreServices.logger,
        storage: storageServiceRef,
        s3: s3ServiceRef,
        gcs: gcsServiceRef,
      },
      factory: ({ auth, catalog, storage, ...deps }) =>
        createMediaStoresService({
          ...deps,
          catalog: { auth, catalog, storage },
        }),
    }),
});
