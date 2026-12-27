import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  UBIQUITI_PLUGIN_ID,
  ubiquitiPermissions,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import { createRouter } from './router';

/**
 * Backend plugin to see the live status of the sites on the consoles in
 * `ubiquiti.consoles`.
 *
 * @public
 */
export const ubiquitiPlugin = createBackendPlugin({
  pluginId: UBIQUITI_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        ubiquiti: ubiquitiServiceRef,
      },
      async init({ httpRouter, permissionsRegistry, ...options }) {
        permissionsRegistry.addPermissions(ubiquitiPermissions);
        httpRouter.use(await createRouter(options));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
