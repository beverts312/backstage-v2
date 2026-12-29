import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  FakeKasa,
  FakeKasaChange,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import express from 'express';

const IS_VALID: Record<string, (value: unknown) => boolean> = {
  on: value => typeof value === 'boolean',
  online: value => typeof value === 'boolean',
  outlet: value => [1, 2, 3].includes(value as number),
  brightness: value =>
    Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 100,
};

function isChange(body: unknown): body is FakeKasaChange {
  return (
    typeof body === 'object' &&
    body !== null &&
    Object.entries(body).every(([key, value]) => IS_VALID[key]?.(value))
  );
}

/** Lets requests change the devices, as if at the wall. */
export function createKasaFixturesRouter({
  devices,
}: FakeKasa): express.Router {
  const router = express.Router();
  router.patch('/:name', express.json(), (req, res) => {
    const device = new Map(Object.entries(devices)).get(req.params.name);
    if (!device) {
      res.status(404).json({
        error: `There is only ${Object.keys(devices).join(', ')}`,
      });
    } else if (!isChange(req.body)) {
      res.status(400).json({
        error: 'Give any of on, brightness, outlet and online',
      });
    } else if (req.body.brightness !== undefined && device !== devices.dimmer) {
      res.status(400).json({ error: 'Only dimmer has a brightness' });
    } else {
      device.set(req.body);
      res.status(204).end();
    }
  });
  return router;
}

/**
 * Runs fake Kasa devices at the first ports in `kasa.hosts`, so the Kasa
 * plugins need no hardware. They can be changed at `/fixtures/kasa`.
 */
export const kasaFixturesPlugin = createBackendPlugin({
  pluginId: 'kasa-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        lifecycle: coreServices.rootLifecycle,
        logger: coreServices.logger,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ config, lifecycle, logger, rootHttpRouter }) {
        const hosts = config.getStringArray('kasa.hosts');
        let fake: FakeKasa;
        try {
          fake = await FakeKasa.start({
            ports: hosts.map(host => Number(host.split(':')[1])),
          });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') {
            throw error;
          }
          // The e2e tests run several of these backends at the same time.
          logger.warn(
            'Using the fake Kasa devices of another dev-backend, as the ports in kasa.hosts are taken',
          );
          return;
        }
        lifecycle.addShutdownHook(() => fake.close());
        rootHttpRouter.use('/fixtures/kasa', createKasaFixturesRouter(fake));
      },
    });
  },
});
