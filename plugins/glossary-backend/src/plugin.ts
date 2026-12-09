import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { GLOSSARY_PLUGIN_ID } from '@internal/backstage-plugin-glossary-common';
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
