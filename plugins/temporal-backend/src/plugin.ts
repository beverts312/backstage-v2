import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  TEMPORAL_PLUGIN_ID,
  temporalPermissions,
} from '@beverts312/backstage-plugin-temporal-common';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import { registerTemporalActions } from './actions';
import { createRouter } from './router';
import { TemporalController } from './TemporalController';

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
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        temporal: temporalClientServiceRef,
      },
      async init(deps) {
        const { actionsRegistry, httpAuth, httpRouter, permissionsRegistry } =
          deps;
        permissionsRegistry.addPermissions(temporalPermissions);

        const controller = new TemporalController(deps);
        registerTemporalActions({ actionsRegistry, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
