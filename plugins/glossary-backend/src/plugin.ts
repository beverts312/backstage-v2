import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  GLOSSARY_PLUGIN_ID,
  glossaryPermissions,
} from '@beverts312/backstage-plugin-glossary-common';
import { DatabaseGlossaryStore } from './database/GlossaryStore';
import { applyDatabaseMigrations } from './database/migrations';
import { glossaryTermPermissionResourceRef, isTermOwner } from './permissions';
import { createRouter } from './router';

/**
 * Backend plugin for managing glossary terms.
 *
 * @public
 */
export const glossaryPlugin = createBackendPlugin({
  pluginId: GLOSSARY_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({
        auditor,
        database,
        httpAuth,
        httpRouter,
        permissions,
        permissionsRegistry,
      }) {
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        const store = await DatabaseGlossaryStore.create({ knex });

        permissionsRegistry.addResourceType({
          resourceRef: glossaryTermPermissionResourceRef,
          permissions: glossaryPermissions,
          rules: [isTermOwner],
          getResources: ids => store.getTermsByIds(ids),
        });

        httpRouter.use(
          await createRouter({
            store,
            httpAuth,
            permissions,
            auditor,
            termRuleset: permissionsRegistry.getPermissionRuleset(
              glossaryTermPermissionResourceRef,
            ),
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
