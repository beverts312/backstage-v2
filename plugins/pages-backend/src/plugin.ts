import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { PAGES_PLUGIN_ID } from '@beverts312/backstage-plugin-pages-common';
import { DatabasePagesStore } from './database/PagesStore';
import { applyDatabaseMigrations } from './database/migrations';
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
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        permissions: coreServices.permissions,
      },
      async init({ auditor, database, httpAuth, httpRouter, permissions }) {
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        const store = await DatabasePagesStore.create({ knex });

        httpRouter.use(
          await createRouter({ store, httpAuth, permissions, auditor }),
        );
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
