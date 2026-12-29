import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';
import { mediaStoresServiceRef } from '@beverts312/backstage-plugin-media-node';
import { readSignedUrlTtl } from './config';
import { MediaEditor } from './edit/MediaEditor';
import { createEditRouter } from './edit/router';
import { createRouter } from './router';

/**
 * Backend plugin that serves the files of media assets to those who may see the
 * asset in the catalog, and changes assets for those who may edit them.
 *
 * @public
 */
export const mediaPlugin = createBackendPlugin({
  pluginId: MEDIA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        stores: mediaStoresServiceRef,
      },
      async init({
        auditor,
        auth,
        catalog,
        config,
        httpAuth,
        httpRouter,
        logger,
        permissions,
        stores,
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
          createEditRouter({
            auditor,
            catalog,
            editor: new MediaEditor({
              auth,
              catalog,
              config,
              integrations: ScmIntegrations.fromConfig(config),
              logger,
            }),
            httpAuth,
            permissions,
          }),
        );
        // The cookie lets <video>, <audio> and <img> load files.
        httpRouter.addAuthPolicy({ path: '/assets', allow: 'user-cookie' });
      },
    });
  },
});
