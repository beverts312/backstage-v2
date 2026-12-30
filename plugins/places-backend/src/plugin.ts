import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  PLACES_PLUGIN_ID,
  placesPermissions,
} from '@beverts312/backstage-plugin-places-common';
import { LayoutStore } from './LayoutStore';
import { CatalogRefresher } from './CatalogRefresher';
import { readPlacesRepo } from './config';
import { PlacementEditor } from './PlacementEditor';
import { createRouter } from './router';

/**
 * Backend plugin to put anything in a place, with commits to the repo in
 * `places.catalogRepo`, and to keep the layouts of places in its database.
 *
 * @public
 */
export const placesPlugin = createBackendPlugin({
  pluginId: PLACES_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init(deps) {
        const { config, database, httpRouter, logger, permissionsRegistry } =
          deps;
        const editor = new PlacementEditor({
          integrations: ScmIntegrations.fromConfig(config),
          logger,
          repo: readPlacesRepo(config),
        });
        permissionsRegistry.addPermissions(placesPermissions);
        httpRouter.use(
          await createRouter({
            ...deps,
            editor,
            layouts: await LayoutStore.create(database),
            refresher: new CatalogRefresher(deps),
          }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
