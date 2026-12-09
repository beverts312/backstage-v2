import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { PAGES_PLUGIN_ID } from '@internal/backstage-plugin-pages-common';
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
