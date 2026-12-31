import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { protectServiceRef } from '@beverts312/backstage-plugin-protect-node';
import { readDeviceCatalogConfig } from '@beverts312/backstage-plugin-smart-home-node';
import { createProtectEntityProvider } from './createProtectEntityProvider';

/**
 * Adds the devices on the consoles in `protect.consoles` to the catalog.
 *
 * @public
 */
export const catalogModuleProtect = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'protect',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        protect: protectServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, protect, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readDeviceCatalogConfig(
          config,
          'protect.catalog',
          // Consoles tell of changes, so this only finds what was missed.
          { defaultFrequency: { minutes: 30 } },
        );
        for (const { name } of protect.listConsoles()) {
          const provider = createProtectEntityProvider({
            console: name,
            protect,
            logger,
            owner,
            taskRunner: scheduler.createScheduledTaskRunner(schedule),
          });
          catalog.addEntityProvider(provider);
          lifecycle.addShutdownHook(() => provider.stop());
        }
      },
    });
  },
});
