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
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
      },
      async init({ database, httpRouter }) {
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        // The store is wired into the REST API in a follow-up change.
        await DatabasePagesStore.create({ knex });

        httpRouter.use(await createRouter());
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
