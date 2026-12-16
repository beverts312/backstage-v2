import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { PagesCollatorFactory } from './collators/PagesCollatorFactory';
import { readSchedule } from './config';

/**
 * Indexes pages terms for search, on the schedule in
 * `search.collators.pages.schedule`.
 *
 * @public
 */
export const searchModulePagesCollator = createBackendModule({
  pluginId: 'search',
  moduleId: 'pages-collator',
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
          factory: new PagesCollatorFactory({ auth, discovery }),
        });
      },
    });
  },
});
