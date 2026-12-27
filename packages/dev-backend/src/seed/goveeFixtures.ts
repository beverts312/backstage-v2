import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { FakeGovee } from '@beverts312/backstage-plugin-govee-node/testUtils';

/**
 * Serves a fake of Govee's cloud from the backend itself, at
 * `/fixtures/govee`, so the Govee plugins need no account or lights. It is
 * the account in the dev app config, under `govee`.
 */
export const goveeFixturesPlugin = createBackendPlugin({
  pluginId: 'govee-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        rootHttpRouter.use('/fixtures/govee', new FakeGovee().handler);
      },
    });
  },
});
