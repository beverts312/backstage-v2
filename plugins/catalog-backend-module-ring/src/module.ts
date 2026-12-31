import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import { readDeviceCatalogConfig } from '@beverts312/backstage-plugin-smart-home-node';
import { createRingEntityProvider } from './createRingEntityProvider';

/**
 * Adds the doorbells and cameras of the linked Ring account to the catalog.
 *
 * @public
 */
export const catalogModuleRing = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'ring',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        ring: ringServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, ring, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readDeviceCatalogConfig(
          config,
          'ring.catalog',
        );
        if (!ring.isConfigured()) {
          return;
        }
        const provider = createRingEntityProvider({
          ring,
          logger,
          owner,
          taskRunner: scheduler.createScheduledTaskRunner(schedule),
        });
        catalog.addEntityProvider(provider);
        lifecycle.addShutdownHook(() => provider.stop());
      },
    });
  },
});
