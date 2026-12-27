import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { FakeHueBridge } from '@beverts312/backstage-plugin-hue-node/testUtils';

/**
 * Serves a fake Hue bridge from the backend itself, at `/fixtures/hue`, so
 * the Hue plugins need no hardware. It is the bridge in the dev app config,
 * under `hue.bridges`.
 */
export const hueFixturesPlugin = createBackendPlugin({
  pluginId: 'hue-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        rootHttpRouter.use('/fixtures/hue', new FakeHueBridge().handler);
      },
    });
  },
});
