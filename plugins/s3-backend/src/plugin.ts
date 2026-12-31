import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  readS3Config,
  s3ServiceRef,
} from '@beverts312/backstage-plugin-s3-node';
import { createRouter } from './router';

/**
 * Backend plugin that serves the objects of the buckets in `s3.buckets`
 * whose `http` setting is `authenticated` or `public`.
 *
 * @public
 */
export const s3Plugin = createBackendPlugin({
  pluginId: 's3',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        s3: s3ServiceRef,
      },
      async init({ config, httpRouter, logger, s3 }) {
        const s3Config = readS3Config(config);
        const exposed = s3Config.buckets.filter(b => b.http !== 'none');
        // Also if there are none, as it has the OpenAPI spec.
        httpRouter.use(createRouter({ s3, config: s3Config, logger }));
        if (exposed.length === 0) {
          logger.info('No S3 bucket is served over HTTP');
          return;
        }
        for (const bucket of exposed) {
          if (bucket.http === 'public') {
            logger.warn(
              `S3 bucket ${bucket.name} is public: anyone can read its objects`,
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
