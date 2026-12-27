import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { hueServiceRef } from '@beverts312/backstage-plugin-hue-node';
import { readHueCatalogConfig } from './config';
import { HueEntityProvider } from './HueEntityProvider';

/**
 * Adds what is on the bridges in `hue.bridges` to the catalog.
 *
 * @public
 */
export const catalogModuleHue = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'hue',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        hue: hueServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, hue, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readHueCatalogConfig(config);
        for (const { name } of hue.listBridges()) {
          const provider = new HueEntityProvider({
            bridge: name,
            hue,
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
