import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  gcsServiceRef,
  readGcsConfig,
} from '@beverts312/backstage-plugin-gcs-node';
import { createRouter } from './router';

/**
 * Backend plugin that serves the objects of the buckets in `gcs.buckets`
 * whose `http` setting is `authenticated` or `public`.
 *
 * @public
 */
export const gcsPlugin = createBackendPlugin({
  pluginId: 'gcs',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        gcs: gcsServiceRef,
      },
      async init({ config, httpRouter, logger, gcs }) {
        const gcsConfig = readGcsConfig(config);
        const exposed = gcsConfig.buckets.filter(b => b.http !== 'none');
        // Also if there are none, as it has the OpenAPI spec.
        httpRouter.use(createRouter({ gcs, config: gcsConfig, logger }));
        if (exposed.length === 0) {
          logger.info('No GCS bucket is served over HTTP');
          return;
        }
        for (const bucket of exposed) {
          if (bucket.http === 'public') {
            logger.warn(
              `GCS bucket ${bucket.name} is public: anyone can read its objects`,
            );
          }
          httpRouter.addAuthPolicy({
            path: `/buckets/${bucket.name}/objects`,
            // The cookie lets <img> and <iframe> load objects.
            allow: bucket.http === 'public' ? 'unauthenticated' : 'user-cookie',
          });
        }
      },
    });
  },
});
