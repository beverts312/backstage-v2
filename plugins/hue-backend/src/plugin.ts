import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  HUE_PLUGIN_ID,
  huePermissions,
} from '@beverts312/backstage-plugin-hue-common';
import { hueServiceRef } from '@beverts312/backstage-plugin-hue-node';
import { registerHueActions } from './actions';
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
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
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
        actionsRegistry,
        auditor,
        auth,
        catalog,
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

        const controller = new HueController({
          auditor,
          auth,
          hue,
          permissions,
        });
        registerHueActions({ actionsRegistry, catalog, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        const stop = publishHueSignals({ hue, logger, signals });
        lifecycle.addShutdownHook(stop);
      },
    });
  },
});
