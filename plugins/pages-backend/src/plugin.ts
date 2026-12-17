import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  PAGES_PLUGIN_ID,
  pagesPermissions,
} from '@beverts312/backstage-plugin-pages-common';
import { createAssetStorage } from './assets/createAssetStorage';
import { readAssetLimits } from './assets/config';
import { DatabasePagesStore } from './database/PagesStore';
import { applyDatabaseMigrations } from './database/migrations';
import { EntityOwners, readEntityOwnersSchedule } from './entityOwners';
import { Labels, readProtectedLabels } from './labels';
import { pagePermissionResourceRef, pageRules } from './permissions';
import { createRouter } from './router';

/**
 * Backend plugin for creating and managing content pages.
 *
 * @public
 */
export const pagesPlugin = createBackendPlugin({
  pluginId: PAGES_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        userInfo: coreServices.userInfo,
      },
      async init({
        auditor,
        auth,
        catalog,
        config,
        database,
        httpAuth,
        httpRouter,
        logger,
        permissions,
        permissionsRegistry,
        scheduler,
        userInfo,
      }) {
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        const store = await DatabasePagesStore.create({ knex });

        permissionsRegistry.addResourceType({
          resourceRef: pagePermissionResourceRef,
          permissions: pagesPermissions,
          rules: Object.values(pageRules),
          getResources: async ids => {
            const resources = await store.getPageResources(ids);
            return ids.map(id => resources.find(r => r.id === id));
          },
        });

        const entityOwners = new EntityOwners({
          store,
          catalog,
          auth,
          logger,
        });
        await scheduler.scheduleTask({
          id: 'pages-entity-owners-refresh',
          ...readEntityOwnersSchedule(config),
          fn: () => entityOwners.refreshAll(),
        });

        httpRouter.use(
          await createRouter({
            store,
            httpAuth,
            permissions,
            auditor,
            userInfo,
            entityOwners,
            pageRuleset: permissionsRegistry.getPermissionRuleset(
              pagePermissionResourceRef,
            ),
            admins: config.getOptionalStringArray('pages.admins') ?? [],
            labels: new Labels(readProtectedLabels(config)),
            assetStorage: createAssetStorage({ config, knex }),
            assetLimits: readAssetLimits(config),
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
        // Lets <img> tags load assets with the Backstage user cookie.
        httpRouter.addAuthPolicy({
          path: '/assets',
          allow: 'user-cookie',
        });
      },
    });
  },
});
