import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { FakeUnifiConsole } from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';

/** The console, for fixtures with devices that are to be on its network. */
export const fakeUnifiConsole = new FakeUnifiConsole();

/**
 * Serves a fake UniFi console from the backend itself, at `/fixtures/unifi`,
 * so the Ubiquiti plugins need no hardware. It is the console in the dev app
 * config, under `ubiquiti.consoles`.
 */
export const unifiFixturesPlugin = createBackendPlugin({
  pluginId: 'unifi-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        rootHttpRouter.use('/fixtures/unifi', fakeUnifiConsole.handler);
      },
    });
  },
});
