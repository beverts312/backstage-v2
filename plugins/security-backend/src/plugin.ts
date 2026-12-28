import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import {
  SECURITY_PLUGIN_ID,
  securityPermissions,
} from '@beverts312/backstage-plugin-security-common';
import { CatalogSync, readCatalogSyncConfig } from './catalog/CatalogSync';
import { EntityStore } from './database/EntityStore';
import { applyDatabaseMigrations } from './database/migrations';
import { PolicyStore } from './database/PolicyStore';
import {
  securityEntityPermissionResourceRef,
  securityEntityRules,
} from './permissions';
import { createRouter } from './router';

/**
 * Backend plugin for security policies, findings and CVEs.
 *
 * @public
 */
export const securityPlugin = createBackendPlugin({
  pluginId: SECURITY_PLUGIN_ID,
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
      }) {
        const { schedule, deleteRemovedAfterMs } =
          readCatalogSyncConfig(config);
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        const entities = new EntityStore(knex);

        // Also registers the permissions that aren't about an entity.
        permissionsRegistry.addResourceType({
          resourceRef: securityEntityPermissionResourceRef,
          permissions: securityPermissions,
          rules: Object.values(securityEntityRules),
          getResources: refs => entities.getEntities(refs),
        });

        const sync = new CatalogSync({
          auth,
          catalog,
          entities,
          logger,
          deleteRemovedAfterMs,
        });
        await scheduler.scheduleTask({
          id: 'security-catalog-refresh',
          ...schedule,
          fn: () => sync.refresh(),
        });

        httpRouter.use(
          await createRouter({
            auditor,
            httpAuth,
            permissions,
            policies: new PolicyStore(knex),
          }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
