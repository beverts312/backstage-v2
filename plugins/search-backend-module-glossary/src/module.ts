import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { GlossaryCollatorFactory } from './collators/GlossaryCollatorFactory';
import { readSchedule } from './config';

/**
 * Indexes glossary terms for search, on the schedule in
 * `search.collators.glossary.schedule`.
 *
 * @public
 */
export const searchModuleGlossaryCollator = createBackendModule({
  pluginId: 'search',
  moduleId: 'glossary-collator',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        config: coreServices.rootConfig,
        discovery: coreServices.discovery,
        scheduler: coreServices.scheduler,
        indexRegistry: searchIndexRegistryExtensionPoint,
      },
      async init({ auth, config, discovery, scheduler, indexRegistry }) {
        indexRegistry.addCollator({
          schedule: scheduler.createScheduledTaskRunner(readSchedule(config)),
          factory: new GlossaryCollatorFactory({ auth, discovery }),
        });
      },
    });
  },
});
