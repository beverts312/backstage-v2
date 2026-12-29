import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';
import {
  MediaDeriver,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { readSignedUrlTtl } from './config';
import { createDeriveRouter } from './derive';
import { createRouter } from './router';

/**
 * Backend plugin that serves the files of media assets to those who may see the
 * asset in the catalog.
 *
 * @public
 */
export const mediaPlugin = createBackendPlugin({
  pluginId: MEDIA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        stores: mediaStoresServiceRef,
        temporal: temporalClientServiceRef,
      },
      async init({
        catalog,
        config,
        httpAuth,
        httpRouter,
        logger,
        permissions,
        stores,
        temporal,
      }) {
        httpRouter.use(
          createRouter({
            catalog,
            httpAuth,
            logger,
            stores,
            signedUrlTtl: readSignedUrlTtl(config),
          }),
        );
        httpRouter.use(
          createDeriveRouter({
            catalog,
            deriver: new MediaDeriver({ config, temporal }),
            httpAuth,
            logger,
            permissions,
            stores,
          }),
        );
        // The cookie lets <video>, <audio> and <img> load files.
        httpRouter.addAuthPolicy({ path: '/assets', allow: 'user-cookie' });
      },
    });
  },
});
