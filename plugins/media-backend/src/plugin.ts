import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';
import {
  MediaDeriver,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { readSignedUrlTtl } from './config';
import { createDeriveRouter } from './derive';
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
        events: eventsServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        stores: mediaStoresServiceRef,
        temporal: temporalClientServiceRef,
      },
      async init({
        auditor,
        auth,
        catalog,
        config,
        events,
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
            deriver: new MediaDeriver({ config, temporal, stores }),
            httpAuth,
            logger,
            permissions,
            stores,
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
              events,
              integrations: ScmIntegrations.fromConfig(config),
              logger,
              stores,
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
