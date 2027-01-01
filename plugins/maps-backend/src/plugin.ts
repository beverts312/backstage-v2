import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { MAPS_PLUGIN_ID } from '@beverts312/backstage-plugin-maps-common';
import { createFrameRouter } from './frame';
import { Geocoder } from './Geocoder';
import { PositionFinder } from './PositionFinder';
import { PositionStore } from './PositionStore';
import { createRouter } from './router';

/**
 * Backend plugin that finds where the buildings and people in the catalog are, and where media
 * assets were recorded.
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
          geocoder: apiKey
            ? new Geocoder(
                apiKey,
                config.getOptionalString('maps.geocoding.apiUrl'),
              )
            : undefined,
          logger,
          store,
        });
        const people =
          config.getOptionalBoolean('maps.people.enabled') ?? false;
        const media = config.getOptionalBoolean('maps.media.enabled') ?? false;
        const map = config.getOptionalConfig('maps.javascript');
        if (map) {
          httpRouter.use(
            await createFrameRouter({
              apiKey: map.getString('apiKey'),
              mapId: map.getString('mapId'),
              appOrigin: new URL(config.getString('app.baseUrl')).origin,
            }),
          );
          // A frame can't sign in. It has nothing but the key, which is not a secret.
          httpRouter.addAuthPolicy({
            path: '/frame',
            allow: 'unauthenticated',
          });
        }
        httpRouter.use(
          await createRouter({ catalog, people, media, finder, httpAuth }),
        );
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
