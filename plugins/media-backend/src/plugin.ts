import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  MEDIA_PLUGIN_ID,
  mediaAssetImportPermission,
} from '@beverts312/backstage-plugin-media-common';
import { eventsServiceRef } from '@backstage/plugin-events-node';
import {
  mediaStoresServiceRef,
  readMediaDefaults,
} from '@beverts312/backstage-plugin-media-node';
import { readSignedUrlTtl } from './config';
import { MediaEditor } from './edit/MediaEditor';
import { createEditRouter } from './edit/router';
import { EntityBucket } from './EntityBucket';
import { MediaImporter } from './import/MediaImporter';
import { createImportRouter } from './import/router';
import { createRouter } from './router';

/**
 * Backend plugin that serves the files of media assets to those who may see the
 * asset in the catalog, changes assets for those who may edit them, and makes assets of
 * files in buckets.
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
        permissionsRegistry: coreServices.permissionsRegistry,
        stores: mediaStoresServiceRef,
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
        permissionsRegistry,
        stores,
      }) {
        const { entityBucket } = readMediaDefaults(config);
        const entities = entityBucket
          ? new EntityBucket({ ref: entityBucket, stores, events, logger })
          : undefined;
        permissionsRegistry.addPermissions([mediaAssetImportPermission]);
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
              entities,
              integrations: ScmIntegrations.fromConfig(config),
              logger,
            }),
            httpAuth,
            permissions,
          }),
        );
        httpRouter.use(
          createImportRouter({
            auditor,
            catalog,
            httpAuth,
            importer: new MediaImporter({
              auth,
              catalog,
              entities,
              logger,
              stores,
            }),
            permissions,
          }),
        );
        // The cookie lets <video>, <audio> and <img> load files.
        httpRouter.addAuthPolicy({ path: '/assets', allow: 'user-cookie' });
      },
    });
  },
});
