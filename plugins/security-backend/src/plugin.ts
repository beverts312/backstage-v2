import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  SECURITY_PLUGIN_ID,
  securityPermissions,
} from '@beverts312/backstage-plugin-security-common';
import { EntityStore } from './database/EntityStore';
import { applyDatabaseMigrations } from './database/migrations';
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
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({ database, httpRouter, permissionsRegistry }) {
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

        httpRouter.use(await createRouter());
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
