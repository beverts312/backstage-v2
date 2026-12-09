import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { policyExtensionPoint } from '@backstage/plugin-permission-node/alpha';
import { AppPermissionPolicy } from './AppPermissionPolicy';

/**
 * Installs the app's permission policy in the permission backend.
 *
 * @public
 */
export const permissionModuleAppPolicy = createBackendModule({
  pluginId: 'permission',
  moduleId: 'app-policy',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        userInfo: coreServices.userInfo,
        policy: policyExtensionPoint,
      },
      async init({ config, userInfo, policy }) {
        policy.setPolicy(new AppPermissionPolicy(config, userInfo));
      },
    });
  },
});
