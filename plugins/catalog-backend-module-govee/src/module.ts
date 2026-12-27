import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';
import { readGoveeCatalogConfig } from './config';
import { GoveeEntityProvider } from './GoveeEntityProvider';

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
        const { owner, schedule } = readGoveeCatalogConfig(config);
        if (!govee.isConfigured()) {
          return;
        }
        const provider = new GoveeEntityProvider({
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
