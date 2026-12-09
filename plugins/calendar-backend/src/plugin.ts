import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { CALENDAR_PLUGIN_ID } from '@beverts312/backstage-plugin-calendar-common';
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
        httpRouter: coreServices.httpRouter,
      },
      async init({ httpRouter }) {
        httpRouter.use(await createRouter());
        httpRouter.addAuthPolicy({
          path: '/health',
          allow: 'unauthenticated',
        });
      },
    });
  },
});
