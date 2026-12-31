import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  FAKE_PROTECT,
  FakeProtectConsole,
} from '@beverts312/backstage-plugin-protect-node/testUtils';
import { FakeUnifiConsole } from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import express from 'express';

const PATH = '/fixtures/unifi';

/** The console, for fixtures with devices that are to be on its network. */
export const fakeUnifiConsole = new FakeUnifiConsole();

const DEVICES = new Map<string, string>(
  Object.entries(FAKE_PROTECT).filter(([name]) => name !== 'apiKey'),
);
const CHANGES: Record<
  string,
  {
    type: 'boolean' | 'number';
    apply(fake: FakeProtectConsole, id: string, value: any): void;
  }
> = {
  open: { type: 'boolean', apply: (fake, id, v) => fake.setOpen(id, v) },
  motion: { type: 'boolean', apply: (fake, id, v) => fake.setMotion(id, v) },
  leak: { type: 'boolean', apply: (fake, id, v) => fake.setLeak(id, v) },
  online: {
    type: 'boolean',
    apply: (fake, id, v) =>
      fake.update(id, { state: v ? 'CONNECTED' : 'DISCONNECTED' }),
  },
  temperature: {
    type: 'number',
    apply: (fake, id, temperature) => fake.setStats(id, { temperature }),
  },
  humidity: {
    type: 'number',
    apply: (fake, id, humidity) => fake.setStats(id, { humidity }),
  },
  light: {
    type: 'number',
    apply: (fake, id, light) => fake.setStats(id, { light }),
  },
};

/** Lets requests change the Protect devices, as if someone was there. */
export function createProtectFixturesRouter(
  fake: FakeProtectConsole,
): express.Router {
  const router = express.Router();
  router.patch('/:name', express.json(), (req, res) => {
    const id = DEVICES.get(req.params.name);
    const changes = Object.entries(req.body ?? {});
    if (!id) {
      res
        .status(404)
        .json({ error: `There is only ${[...DEVICES.keys()].join(', ')}` });
      return;
    }
    if (
      !changes.length ||
      !changes.every(
        ([key, value]) =>
          Object.hasOwn(CHANGES, key) && typeof value === CHANGES[key].type,
      )
    ) {
      res
        .status(400)
        .json({ error: `Give any of ${Object.keys(CHANGES).join(', ')}` });
      return;
    }
    try {
      changes.forEach(([key, value]) => CHANGES[key].apply(fake, id, value));
      res.status(204).end();
    } catch (error) {
      // Such as opening a camera.
      res.status(400).json({ error: (error as Error).message });
    }
  });
  return router;
}

/**
 * Serves a fake UniFi console from the backend itself, at `/fixtures/unifi`,
 * so the Ubiquiti and Protect plugins need no hardware. It is the console in the dev
 * app config, under `ubiquiti.consoles`. Its Protect devices can be changed at
 * `/fixtures/protect`.
 */
export const unifiFixturesPlugin = createBackendPlugin({
  pluginId: 'unifi-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        lifecycle: coreServices.rootLifecycle,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ lifecycle, rootHttpRouter }) {
        const fake = new FakeProtectConsole({
          beside: fakeUnifiConsole.handler,
          driftEveryMs: 5_000,
        });
        lifecycle.addShutdownHook(() => fake.close());
        rootHttpRouter.use(PATH, fake.handler);
        for (const path of FakeProtectConsole.socketPaths) {
          rootHttpRouter.addWebSocketHandler({
            path: `${PATH}${path}`,
            handler: ({ request, socket, head }) =>
              fake.handleUpgrade(request, socket, head),
          });
        }
        rootHttpRouter.use(
          '/fixtures/protect',
          createProtectFixturesRouter(fake),
        );
      },
    });
  },
});
