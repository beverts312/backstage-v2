import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { MEASURES } from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeExtensionPoint } from '@beverts312/backstage-plugin-smart-home-node';
import {
  FAKE_SENSORS,
  FakeSensor,
  FakeSensorProvider,
} from '@beverts312/backstage-plugin-smart-home-node/testUtils';
import express from 'express';

/** The sensors in examples/places.yaml, by their `spec.deviceId`. */
export const EXAMPLE_SENSORS: Record<string, FakeSensor> = {
  ...FAKE_SENSORS,
  'back-yard': { temperature: 12, humidity: 70, light: 9000, motion: false },
  'front-yard': { motion: false },
  porch: { temperature: 9, light: 400, contact: false },
};

/** Whether a request may set these. The fake itself trusts its callers. */
function isValid(values: unknown): values is FakeSensor {
  return (
    typeof values === 'object' &&
    values !== null &&
    Object.entries(values).every(([key, value]) => {
      if (['motion', 'contact', 'leak', 'reachable'].includes(key)) {
        return typeof value === 'boolean';
      }
      return MEASURES.some(m => m === key) && typeof value === 'number';
    })
  );
}

/** Lets requests change what the fake sensors measure. */
export function createSensorsFixturesRouter(
  provider: FakeSensorProvider,
): express.Router {
  const router = express.Router();
  router.patch('/:id', express.json(), async (req, res) => {
    const { id } = req.params;
    if (!(await provider.readings.getKnownReadings()).has(id)) {
      res.status(404).json({ error: `There is no fake sensor '${id}'` });
    } else if (!isValid(req.body)) {
      res.status(400).json({
        error: `Give any of ${MEASURES.join(', ')} and reachable`,
      });
    } else {
      provider.set(id, req.body);
      res.json((await provider.readings.getKnownReadings()).get(id));
    }
  });
  return router;
}

/**
 * Fake sensors for the smart home plugin, whose readings change by themselves. They
 * can also be set, at `/fixtures/sensors`.
 */
export const sensorsFixturesModule = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'sensors-fixtures',
  register(reg) {
    reg.registerInit({
      deps: {
        rootHttpRouter: coreServices.rootHttpRouter,
        smartHome: smartHomeExtensionPoint,
      },
      async init({ rootHttpRouter, smartHome }) {
        const provider = new FakeSensorProvider({
          title: 'Example sensors',
          sensors: EXAMPLE_SENSORS,
          driftEveryMs: 5_000,
        });
        smartHome.addProvider(provider);
        rootHttpRouter.use(
          '/fixtures/sensors',
          createSensorsFixturesRouter(provider),
        );
      },
    });
  },
});
