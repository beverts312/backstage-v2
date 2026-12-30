import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  RING_PLUGIN_ID,
  ringPermissions,
} from '@beverts312/backstage-plugin-ring-common';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import { storageServiceRef } from '@beverts312/backstage-plugin-storage-node';
import { AssetImporter } from './exports/AssetImporter';
import { ExportController } from './exports/ExportController';
import { MediaApi } from './exports/MediaApi';
import { RingExporter } from './exports/RingExporter';
import { LiveSessions } from './LiveSessions';
import { RingController } from './RingController';
import { RingStore } from './RingStore';
import { createRouter, PUBLIC_PATHS } from './router';
import { createRingSignals } from './signals';

/**
 * Backend plugin that links the Ring account of the app in `ring`, keeps its tokens, hears
 * from Ring what happens, copies recordings to buckets, and starts live video.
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
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        discovery: coreServices.discovery,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        ring: ringServiceRef,
        scheduler: coreServices.scheduler,
        signals: signalsServiceRef,
        storage: storageServiceRef,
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
        const signals = createRingSignals(deps);
        const onChange = () => signals.publish({ type: 'export' });
        const exporter = new RingExporter({
          ...deps,
          exports: store.exports,
          onChange,
        });
        const importer = new AssetImporter({
          ...deps,
          exports: store.exports,
          media: new MediaApi(deps),
          onChange,
        });
        const exports = new ExportController({
          ...deps,
          exporter,
          importer,
          exports: store.exports,
        });
        const live = new LiveSessions(deps);
        const controller = new RingController({
          ...deps,
          exports,
          live,
          store,
        });
        httpRouter.use(await createRouter({ ...deps, controller }));
        for (const path of Object.values(PUBLIC_PATHS)) {
          httpRouter.addAuthPolicy({ path, allow: 'unauthenticated' });
        }

        lifecycle.addShutdownHook(async () => {
          signals.stop();
          importer.stop();
          await Promise.all([exporter.stop(), live.stop()]);
        });
        if (ring.isConfigured()) {
          lifecycle.addStartupHook(() => exporter.start());
        }
      },
    });
  },
});
