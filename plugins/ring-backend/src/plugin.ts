import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  RING_PLUGIN_ID,
  ringPermissions,
} from '@beverts312/backstage-plugin-ring-common';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import { RingController } from './RingController';
import { RingStore } from './RingStore';
import { createRouter, PUBLIC_PATHS } from './router';
import { publishRingSignals } from './signals';

/**
 * Backend plugin that links the Ring account of the app in `ring`, keeps its tokens, and
 * hears from Ring what happens.
 *
 * @public
 */
export const ringPlugin = createBackendPlugin({
  pluginId: RING_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        ring: ringServiceRef,
        scheduler: coreServices.scheduler,
        signals: signalsServiceRef,
      },
      async init(deps) {
        const { database, httpRouter, lifecycle, ring, scheduler } = deps;
        deps.permissionsRegistry.addPermissions(ringPermissions);

        const store = await RingStore.create(database);
        if (ring.isConfigured()) {
          ring.useLinkStore(store);
          await scheduler.scheduleTask({
            id: 'delete-old',
            frequency: { minutes: 1 },
            timeout: { minutes: 1 },
            fn: () => store.deleteOld(),
          });
        }
        const controller = new RingController({ ...deps, store });
        httpRouter.use(await createRouter({ ...deps, controller }));
        for (const path of Object.values(PUBLIC_PATHS)) {
          httpRouter.addAuthPolicy({ path, allow: 'unauthenticated' });
        }

        lifecycle.addShutdownHook(publishRingSignals(deps));
      },
    });
  },
});
