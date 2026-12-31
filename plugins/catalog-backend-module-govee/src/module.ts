import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';
import { readDeviceCatalogConfig } from '@beverts312/backstage-plugin-smart-home-node';
import { createGoveeEntityProvider } from './createGoveeEntityProvider';

/**
 * Adds the lights of the account in `govee` to the catalog.
 *
 * @public
 */
export const catalogModuleGovee = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'govee',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        govee: goveeServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, govee, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readDeviceCatalogConfig(
          config,
          'govee.catalog',
          // Each time takes a request of those that Govee allows in a day.
          { defaultFrequency: { minutes: 30 } },
        );
        if (!govee.isConfigured()) {
          return;
        }
        const provider = createGoveeEntityProvider({
          govee,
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
