import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { ScmIntegrations } from '@backstage/integration';
import {
  catalogProcessingExtensionPoint,
  catalogServiceRef,
} from '@backstage/plugin-catalog-node';
import {
  readUbiquitiAssociations,
  readUbiquitiCatalogRepo,
  ubiquitiServiceRef,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { readUbiquitiCatalogConfig } from './config';
import { UbiquitiEntityProvider } from './UbiquitiEntityProvider';
import { UbiquitiProcessor } from './UbiquitiProcessor';

/**
 * Adds the sites and devices of the consoles in `ubiquiti.consoles` to the
 * catalog.
 *
 * @public
 */
export const catalogModuleUbiquiti = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'ubiquiti',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        processing: catalogProcessingExtensionPoint,
        scheduler: coreServices.scheduler,
        ubiquiti: ubiquitiServiceRef,
      },
      async init(deps) {
        const { auth, catalog, config, logger, scheduler, ubiquiti } = deps;
        const { owner, schedule, associationsSchedule } =
          readUbiquitiCatalogConfig(config);
        const repo = readUbiquitiCatalogRepo(config);
        const integrations = ScmIntegrations.fromConfig(config);

        deps.processing.addProcessor(new UbiquitiProcessor());
        for (const { name } of ubiquiti.listConsoles()) {
          deps.processing.addEntityProvider(
            new UbiquitiEntityProvider({
              console: name,
              ubiquiti,
              ...(repo && {
                readAssociations: () =>
                  readUbiquitiAssociations({ integrations, repo }),
              }),
              auth,
              catalog,
              logger,
              owner,
              taskRunner: scheduler.createScheduledTaskRunner(schedule),
              associationsTaskRunner:
                scheduler.createScheduledTaskRunner(associationsSchedule),
            }),
          );
        }
      },
    });
  },
});
