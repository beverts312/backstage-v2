import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { FakeNest } from '@beverts312/backstage-plugin-nest-node/testUtils';

/**
 * Serves a fake of Google's APIs for Nest from the backend itself, at
 * `/fixtures/nest`, so the Nest plugins need no account or thermostats. It is
 * the account in the dev app config, under `nest`.
 */
export const nestFixturesPlugin = createBackendPlugin({
  pluginId: 'nest-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        rootHttpRouter.use('/fixtures/nest', new FakeNest().handler);
      },
    });
  },
});
