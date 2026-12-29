import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  KASA_PLUGIN_ID,
  kasaPermissions,
} from '@beverts312/backstage-plugin-kasa-common';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import { KasaDeviceFinder } from './KasaDeviceFinder';

/**
 * Backend plugin to see and control the Kasa devices in the catalog. It has no
 * API yet: it only connects to them, and has the permissions.
 *
 * @public
 */
export const kasaPlugin = createBackendPlugin({
  pluginId: KASA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        ubiquiti: ubiquitiServiceRef,
      },
      async init(deps) {
        const { config, lifecycle, logger, permissionsRegistry, scheduler } =
          deps;
        permissionsRegistry.addPermissions(kasaPermissions);

        const kasa = createKasaService({ config, logger });
        lifecycle.addShutdownHook(() => kasa.stop());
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
