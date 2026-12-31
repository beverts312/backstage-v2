import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { nestServiceRef } from '@beverts312/backstage-plugin-nest-node';
import { readDeviceCatalogConfig } from '@beverts312/backstage-plugin-smart-home-node';
import { createNestEntityProvider } from './createNestEntityProvider';

/**
 * Adds the thermostats of the account in `nest` to the catalog.
 *
 * @public
 */
export const catalogModuleNest = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'nest',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        nest: nestServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, nest, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readDeviceCatalogConfig(
          config,
          'nest.catalog',
        );
        if (!nest.isConfigured()) {
          return;
        }
        const provider = createNestEntityProvider({
          nest,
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
