import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  GOVEE_PLUGIN_ID,
  goveePermissions,
} from '@beverts312/backstage-plugin-govee-common';

/**
 * Backend plugin to see and control the lights of the Govee account in
 * `govee`. It has no API yet, only its permissions.
 *
 * @public
 */
export const goveePlugin = createBackendPlugin({
  pluginId: GOVEE_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: { permissionsRegistry: coreServices.permissionsRegistry },
      async init({ permissionsRegistry }) {
        permissionsRegistry.addPermissions(goveePermissions);
      },
    });
  },
});
