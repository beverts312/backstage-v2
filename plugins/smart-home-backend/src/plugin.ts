import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  SMART_HOME_PLUGIN_ID,
  smartHomePermissions,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import { registerSmartHomeActions } from './actions';
import { readStaleAfterMs } from './config';
import { DeviceController } from './DeviceController';
import { LiveSessions } from './LiveSessions';
import { ProviderRegistry } from './ProviderConnection';
import { createRouter } from './router';
import { createSmartHomeSignals } from './signals';

/**
 * Backend plugin to see and control smart home devices. Modules add the devices of a
 * vendor through `smartHomeExtensionPoint`.
 *
 * @public
 */
export const smartHomePlugin = createBackendPlugin({
  pluginId: SMART_HOME_PLUGIN_ID,
  register(env) {
    const registry = new ProviderRegistry();
    env.registerExtensionPoint(smartHomeExtensionPoint, {
      addProvider: provider => registry.add(provider),
    });

    env.registerInit({
      deps: {
        actionsRegistry: actionsRegistryServiceRef,
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        signals: signalsServiceRef,
      },
      async init(deps) {
        const { actionsRegistry, catalog, httpAuth, httpRouter, lifecycle } =
          deps;
        deps.permissionsRegistry.addPermissions(smartHomePermissions);

        const staleAfterMs = readStaleAfterMs(deps.config);
        const providers = registry.connect({
          staleAfterMs,
          logger: deps.logger,
          signals: createSmartHomeSignals(deps),
        });
        const live = new LiveSessions();
        const controller = new DeviceController({
          ...deps,
          live,
          providers,
          staleAfterMs,
        });
        registerSmartHomeActions({ actionsRegistry, catalog, controller });
        httpRouter.use(await createRouter({ controller, httpAuth }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });

        // Not before, as nothing waits for the first answers.
        lifecycle.addStartupHook(() =>
          providers.forEach(provider => provider.start()),
        );
        lifecycle.addShutdownHook(async () => {
          await live.stop();
          providers.forEach(provider => provider.stop());
        });
      },
    });
  },
});
