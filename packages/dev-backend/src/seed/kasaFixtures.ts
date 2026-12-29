import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import {
  FakeKasa,
  FakeKasaChange,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { FAKE_UNIFI } from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import express from 'express';
import { fakeUnifiConsole } from './unifiFixtures';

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
 * Runs fake Kasa devices, so the Kasa plugins need no hardware. They are clients
 * of the Cabin site of the fake UniFi console, and in examples/kasa.yaml. They
 * can be changed at `/fixtures/kasa`.
 */
export const kasaFixturesPlugin = createBackendPlugin({
  pluginId: 'kasa-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        lifecycle: coreServices.rootLifecycle,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ lifecycle, rootHttpRouter }) {
        const fake = await FakeKasa.start();
        lifecycle.addShutdownHook(() => fake.close());
        for (const { entityRef, host, macAddress, name } of fake.sources) {
          fakeUnifiConsole.connectClient(FAKE_UNIFI.cabin, {
            id: entityRef,
            type: 'WIRELESS',
            name,
            connectedAt: '2026-01-02T03:04:05Z',
            // With a port, which a real console never gives.
            ipAddress: host,
            access: { type: 'DEFAULT' },
            macAddress,
            uplinkDeviceId: FAKE_UNIFI.cabinRouter,
          });
        }
        rootHttpRouter.use('/fixtures/kasa', createKasaFixturesRouter(fake));
      },
    });
  },
});
