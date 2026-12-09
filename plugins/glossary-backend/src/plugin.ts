import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { GLOSSARY_PLUGIN_ID } from '@internal/backstage-plugin-glossary-common';
import { DatabaseGlossaryStore } from './database/GlossaryStore';
import { applyDatabaseMigrations } from './database/migrations';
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
        database: coreServices.database,
        httpRouter: coreServices.httpRouter,
      },
      async init({ database, httpRouter }) {
        const knex = await database.getClient();
        if (!database.migrations?.skip) {
          await applyDatabaseMigrations(knex);
        }
        // The store is wired into the REST API in a follow-up change.
        await DatabaseGlossaryStore.create({ knex });

        httpRouter.use(await createRouter());
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
