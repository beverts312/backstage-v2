import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { MAPS_PLUGIN_ID } from '@beverts312/backstage-plugin-maps-common';
import { Geocoder } from './Geocoder';
import { PositionFinder } from './PositionFinder';
import { PositionStore } from './PositionStore';
import { createRouter } from './router';

/**
 * Backend plugin that finds where the buildings and contacts in the catalog are.
 *
 * @public
 */
export const mapsPlugin = createBackendPlugin({
  pluginId: MAPS_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init(deps) {
        const { catalog, config, httpAuth, httpRouter, logger } = deps;
        const store = await PositionStore.create(deps.database);
        // Also without a key, as there may have been one before.
        await deps.scheduler.scheduleTask({
          id: 'delete-old-positions',
          frequency: { hours: 6 },
          timeout: { minutes: 5 },
          fn: () => store.deleteOld(),
        });
        const apiKey = config.getOptionalString('maps.geocoding.apiKey');
        const finder = new PositionFinder({
          geocoder: apiKey ? new Geocoder(apiKey) : undefined,
          logger,
          store,
        });
        const contacts =
          config.getOptionalBoolean('maps.contacts.enabled') ?? false;
        httpRouter.use(
          await createRouter({ catalog, contacts, finder, httpAuth }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
