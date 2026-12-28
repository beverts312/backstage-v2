import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  NEST_PLUGIN_ID,
  nestPermissions,
} from '@beverts312/backstage-plugin-nest-common';
import { nestServiceRef } from '@beverts312/backstage-plugin-nest-node';
import { registerNestActions } from './actions';
import { NestController } from './NestController';
import { createRouter } from './router';
import { publishNestSignals } from './signals';

/**
 * Backend plugin to see and control the thermostats of the account in `nest`.
 *
 * @public
 */
export const nestPlugin = createBackendPlugin({
  pluginId: NEST_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        nest: nestServiceRef,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        signals: signalsServiceRef,
      },
      async init({
        actionsRegistry,
        auditor,
        auth,
        catalog,
        httpAuth,
        httpRouter,
        lifecycle,
        logger,
        nest,
        permissions,
        permissionsRegistry,
        signals,
      }) {
        permissionsRegistry.addPermissions(nestPermissions);

        const controller = new NestController({
          auditor,
          auth,
          logger,
          nest,
          permissions,
        });
        registerNestActions({ actionsRegistry, catalog, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const stop = publishNestSignals({ logger, nest, signals });
        lifecycle.addShutdownHook(stop);
      },
    });
  },
});
