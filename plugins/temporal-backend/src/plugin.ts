import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  TEMPORAL_PLUGIN_ID,
  temporalPermissions,
} from '@beverts312/backstage-plugin-temporal-common';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { createRouter } from './router';

/**
 * Backend plugin to browse the Temporal clusters in `temporal.connections`.
 *
 * @public
 */
export const temporalPlugin = createBackendPlugin({
  pluginId: TEMPORAL_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        temporal: temporalClientServiceRef,
      },
      async init({ httpRouter, permissionsRegistry, ...options }) {
        permissionsRegistry.addPermissions(temporalPermissions);
        httpRouter.use(await createRouter(options));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
