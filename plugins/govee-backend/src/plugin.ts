import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  GOVEE_PLUGIN_ID,
  goveePermissions,
} from '@beverts312/backstage-plugin-govee-common';
import { goveeServiceRef } from '@beverts312/backstage-plugin-govee-node';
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
        auditor: coreServices.auditor,
        auth: coreServices.auth,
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
        auditor,
        auth,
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
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const stop = publishGoveeSignals({ govee, logger, signals });
        lifecycle.addShutdownHook(stop);
      },
    });
  },
});
