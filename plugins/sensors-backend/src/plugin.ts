import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  SENSORS_PLUGIN_ID,
  sensorsPermissions,
} from '@beverts312/backstage-plugin-sensors-common';
import { sensorsExtensionPoint } from '@beverts312/backstage-plugin-sensors-node';
import { readSensorsConfig } from './config';
import { createRouter } from './router';
import { SensorController } from './SensorController';
import { SensorProviders } from './SensorReader';
import { createSignalSender } from './signals';

/**
 * Backend plugin to see what sensors measure. Modules add the sensors of a
 * vendor through `sensorsExtensionPoint`.
 *
 * @public
 */
export const sensorsPlugin = createBackendPlugin({
  pluginId: SENSORS_PLUGIN_ID,
  register(env) {
    const providers = new SensorProviders();
    env.registerExtensionPoint(sensorsExtensionPoint, {
      addProvider: provider => providers.add(provider),
    });

    env.registerInit({
      deps: {
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        signals: signalsServiceRef,
      },
      async init({
        catalog,
        config,
        httpAuth,
        httpRouter,
        lifecycle,
        logger,
        permissions,
        permissionsRegistry,
        signals,
      }) {
        permissionsRegistry.addPermissions(sensorsPermissions);

        const { audience, staleAfterMs } = readSensorsConfig(config);
        const reader = providers.createReader({
          logger,
          staleAfterMs,
          onChange: createSignalSender({ audience, logger, signals }),
        });
        const controller = new SensorController({
          catalog,
          permissions,
          reader,
          staleAfterMs,
        });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        // Not before, as nothing waits for the first answers.
        lifecycle.addStartupHook(() => reader.start());
        lifecycle.addShutdownHook(() => reader.stop());
      },
    });
  },
});
