import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  STORAGE_PLUGIN_ID,
  storagePermissions,
} from '@beverts312/backstage-plugin-storage-common';
import { storageServiceRef } from '@beverts312/backstage-plugin-storage-node';
import { createRouter } from './router';

/**
 * Backend plugin that lets those with permission list, download, upload and delete the
 * objects of buckets in the catalog, and see how large those are.
 *
 * @public
 */
export const storagePlugin = createBackendPlugin({
  pluginId: STORAGE_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        cache: coreServices.cache,
        catalog: catalogServiceRef,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        storage: storageServiceRef,
      },
      async init({ httpRouter, permissionsRegistry, ...options }) {
        permissionsRegistry.addPermissions(storagePermissions);
        httpRouter.use(createRouter(options));
        // The cookie lets the browser save a file by itself. Nothing else takes it.
        httpRouter.addAuthPolicy({ path: '/download', allow: 'user-cookie' });
      },
    });
  },
});
