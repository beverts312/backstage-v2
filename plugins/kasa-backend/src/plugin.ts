import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  KASA_PLUGIN_ID,
  kasaPermissions,
} from '@beverts312/backstage-plugin-kasa-common';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import { registerKasaActions } from './actions';
import { KasaController } from './KasaController';
import { KasaDeviceFinder } from './KasaDeviceFinder';
import { createRouter } from './router';
import { publishKasaSignals } from './signals';

/**
 * Backend plugin to see and control the Kasa devices in the catalog.
 *
 * @public
 */
export const kasaPlugin = createBackendPlugin({
  pluginId: KASA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        signals: signalsServiceRef,
        ubiquiti: ubiquitiServiceRef,
      },
      async init(deps) {
        const {
          actionsRegistry,
          catalog,
          config,
          httpAuth,
          httpRouter,
          lifecycle,
          logger,
          permissionsRegistry,
          scheduler,
          signals,
        } = deps;
        permissionsRegistry.addPermissions(kasaPermissions);

        const kasa = createKasaService({ config, logger });
        lifecycle.addShutdownHook(() => kasa.stop());
        publishKasaSignals({ kasa, logger, signals });

        const controller = new KasaController({ ...deps, kasa });
        registerKasaActions({ actionsRegistry, catalog, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const finder = new KasaDeviceFinder(deps);
        await scheduler.scheduleTask({
          id: 'find-devices',
          // Each backend has its own connections.
          scope: 'local',
          initialDelay: { seconds: 3 },
          frequency: { seconds: 30 },
          timeout: { minutes: 1 },
          // If the catalog can't be read, the devices stay as they were.
          fn: async () => kasa.setDevices(await finder.find()),
        });
      },
    });
  },
});
