import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  KASA_PLUGIN_ID,
  kasaPermissions,
} from '@beverts312/backstage-plugin-kasa-common';

/**
 * Backend plugin to see and control the devices in `kasa.hosts`. It has no API
 * yet, only its permissions.
 *
 * @public
 */
export const kasaPlugin = createBackendPlugin({
  pluginId: KASA_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: { permissionsRegistry: coreServices.permissionsRegistry },
      async init({ permissionsRegistry }) {
        permissionsRegistry.addPermissions(kasaPermissions);
      },
    });
  },
});
