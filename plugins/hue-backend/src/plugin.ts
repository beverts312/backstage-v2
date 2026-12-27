import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  HUE_PLUGIN_ID,
  huePermissions,
} from '@beverts312/backstage-plugin-hue-common';
import { hueServiceRef } from '@beverts312/backstage-plugin-hue-node';
import { HueController } from './HueController';
import { createRouter } from './router';
import { publishHueSignals } from './signals';

/**
 * Backend plugin to see and control the lights of the bridges in
 * `hue.bridges`.
 *
 * @public
 */
export const huePlugin = createBackendPlugin({
  pluginId: HUE_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        hue: hueServiceRef,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        signals: signalsServiceRef,
      },
      async init({
        auditor,
        httpAuth,
        httpRouter,
        hue,
        lifecycle,
        logger,
        permissions,
        permissionsRegistry,
        signals,
      }) {
        permissionsRegistry.addPermissions(huePermissions);

        const controller = new HueController({ auditor, hue, permissions });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const stop = publishHueSignals({ hue, logger, signals });
        lifecycle.addShutdownHook(stop);
      },
    });
  },
});
