import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { kasaServiceRef } from '@beverts312/backstage-plugin-kasa-node';
import { readKasaCatalogConfig } from './config';
import { KasaEntityProvider } from './KasaEntityProvider';

/**
 * Adds the devices in `kasa.hosts` to the catalog.
 *
 * @public
 */
export const catalogModuleKasa = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'kasa',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        kasa: kasaServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, kasa, lifecycle, logger, scheduler }) {
        const { owner, schedule } = readKasaCatalogConfig(config);
        if (!kasa.listHosts().length) {
          return;
        }
        const provider = new KasaEntityProvider({
          kasa,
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
