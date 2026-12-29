import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { gcsServiceRef } from '@beverts312/backstage-plugin-gcs-node';
import { s3ServiceRef } from '@beverts312/backstage-plugin-s3-node';
import { createMediaStoresService } from './createMediaStoresService';
import { MediaStoresService } from './types';

/**
 * The stores with the files of media assets. Backend plugins list it in `deps`;
 * it needs no setup beyond `media.stores` in config.
 *
 * @public
 */
export const mediaStoresServiceRef = createServiceRef<MediaStoresService>({
  id: 'media.stores',
  scope: 'root',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.rootLogger,
        s3: s3ServiceRef,
        gcs: gcsServiceRef,
      },
      factory: deps => createMediaStoresService(deps),
    }),
});
