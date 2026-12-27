import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  GOVEE_PLUGIN_ID,
  goveePermissions,
} from '@beverts312/backstage-plugin-govee-common';
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';
import { registerGoveeActions } from './actions';
import { GoveeController } from './GoveeController';
import { createRouter } from './router';
import { publishGoveeSignals } from './signals';

/**
 * Backend plugin to see and control the lights of the Govee account in
 * `govee`.
 *
 * @public
 */
export const goveePlugin = createBackendPlugin({
  pluginId: GOVEE_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        govee: goveeServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        signals: signalsServiceRef,
      },
      async init({
        actionsRegistry,
        auditor,
        auth,
        catalog,
        govee,
        httpAuth,
        httpRouter,
        lifecycle,
        logger,
        permissions,
        permissionsRegistry,
        signals,
      }) {
        permissionsRegistry.addPermissions(goveePermissions);

        const controller = new GoveeController({
          auditor,
          auth,
          govee,
          logger,
          permissions,
        });
        registerGoveeActions({ actionsRegistry, catalog, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const stop = publishGoveeSignals({ govee, logger, signals });
        lifecycle.addShutdownHook(stop);
      },
    });
  },
});
