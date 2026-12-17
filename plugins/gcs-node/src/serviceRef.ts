import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createGcsService } from './createGcsService';
import { GcsService } from './types';

/**
 * The Cloud Storage service. Backend plugins list it in `deps`; it needs no
 * setup beyond `gcs.buckets` in config.
 *
 * @public
 */
export const gcsServiceRef = createServiceRef<GcsService>({
  id: 'gcs.service',
  scope: 'root',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.rootLogger,
      },
      factory: ({ config, logger }) => createGcsService({ config, logger }),
    }),
});
