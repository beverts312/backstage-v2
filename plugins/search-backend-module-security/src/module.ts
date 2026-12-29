import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { SecurityPolicyCollatorFactory } from './collators/SecurityPolicyCollatorFactory';
import { readSchedule } from './config';

/**
 * Indexes security policies for search, on the schedule in
 * `search.collators.security.schedule`.
 *
 * @public
 */
export const searchModuleSecurityCollator = createBackendModule({
  pluginId: 'search',
  moduleId: 'security-collator',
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
          factory: new SecurityPolicyCollatorFactory({ auth, discovery }),
        });
      },
    });
  },
});
