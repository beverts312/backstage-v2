import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  CALENDAR_PLUGIN_ID,
  calendarPermissions,
} from '@beverts312/backstage-plugin-calendar-common';
import { DatabaseCalendarStore } from './database/CalendarStore';
import { applyDatabaseMigrations } from './database/migrations';
import { createRouter } from './router';

/**
 * Backend plugin for company calendar events.
 *
 * @public
 */
export const calendarPlugin = createBackendPlugin({
  pluginId: CALENDAR_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        auditor: coreServices.auditor,
        config: coreServices.rootConfig,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
      },
      async init({
        auditor,
        config,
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
        const store = await DatabaseCalendarStore.create({ knex });

        permissionsRegistry.addPermissions(calendarPermissions);

        // An empty list means none are configured, so any category is allowed.
        const categories = config
          .getOptionalConfigArray('calendar.categories')
          ?.map(category => category.getString('id'));

        httpRouter.use(
          await createRouter({
            store,
            httpAuth,
            permissions,
            auditor,
            categories: categories?.length ? categories : undefined,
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
