import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  NEST_PLUGIN_ID,
  nestPermissions,
} from '@beverts312/backstage-plugin-nest-common';

/**
 * Backend plugin to see and control the thermostats of the account in `nest`.
 * It has no API yet, only its permissions.
 *
 * @public
 */
export const nestPlugin = createBackendPlugin({
  pluginId: NEST_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: { permissionsRegistry: coreServices.permissionsRegistry },
      async init({ permissionsRegistry }) {
        permissionsRegistry.addPermissions(nestPermissions);
      },
    });
  },
});
