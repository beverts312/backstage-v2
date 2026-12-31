import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import { createKasaDeviceProvider } from './createKasaDeviceProvider';
import { KasaDeviceFinder } from './KasaDeviceFinder';

/**
 * Adds the Kasa devices that are in the catalog.
 *
 * @public
 */
export const smartHomeModuleKasa = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'kasa',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
        smartHome: smartHomeExtensionPoint,
        ubiquiti: ubiquitiServiceRef,
      },
      async init(deps) {
        const { config, lifecycle, logger, scheduler, smartHome } = deps;
        const kasa = createKasaService({ config, logger });
        lifecycle.addShutdownHook(() => kasa.stop());

        let isReady = false;
        smartHome.addProvider(
          createKasaDeviceProvider({ isReady: () => isReady, kasa, logger }),
        );

        const finder = new KasaDeviceFinder(deps);
        await scheduler.scheduleTask({
          id: 'find-kasa-devices',
          // Each backend has its own connections.
          scope: 'local',
          initialDelay: { seconds: 3 },
          frequency: { seconds: 30 },
          timeout: { minutes: 1 },
          // If the catalog can't be read, the devices stay as they were.
          fn: async () => {
            const devices = await finder.find();
            isReady = true;
            kasa.setDevices(devices);
          },
        });
      },
    });
  },
});
