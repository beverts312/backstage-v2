import {
  coreServices,
  createServiceFactory,
  createServiceRef,
} from '@backstage/backend-plugin-api';
import { createS3Service } from './createS3Service';
import { S3Service } from './types';

/**
 * The S3 service. Backend plugins list it in `deps`; it needs no setup beyond
 * `s3.buckets` in config.
 *
 * @public
 */
export const s3ServiceRef = createServiceRef<S3Service>({
  id: 's3.service',
  scope: 'root',
  defaultFactory: async service =>
    createServiceFactory({
      service,
      deps: {
        config: coreServices.rootConfig,
        logger: coreServices.rootLogger,
      },
      factory: ({ config, logger }) => createS3Service({ config, logger }),
    }),
});
