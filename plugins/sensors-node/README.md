# @beverts312/backstage-plugin-sensors-node

A node library for adding the sensors of a vendor to the sensors plugin: the
contract for reading them, and the entities to make for them. What a sensor
measures and in which unit is in [sensors-common](../sensors-common/README.md).

> [!WARNING]
> Unstable. No vendor uses this yet, and it may change in any release until the
> first one does.

## Adding a vendor

Make a backend module for [sensors-backend](../sensors-backend/README.md),
`sensors-backend-module-<vendor>`, with a provider:

```ts
import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  SensorProvider,
  sensorsExtensionPoint,
} from '@beverts312/backstage-plugin-sensors-node';

const provider: SensorProvider = {
  id: 'acme',
  pollInterval: { minutes: 1 },
  async getStates() {
    const devices = await acme.listDevices();
    const observedAt = new Date().toISOString();
    return new Map(
      devices.map(({ id, online, celsius }) => [
        id,
        {
          reachable: online,
          readings: { temperature: { value: celsius, observedAt } },
        },
      ]),
    );
  },
};

export default createBackendModule({
  pluginId: 'sensors',
  moduleId: 'acme',
  register(reg) {
    reg.registerInit({
      deps: { sensors: sensorsExtensionPoint },
      init: async ({ sensors }) => sensors.addProvider(provider),
    });
  },
});
```

- **`getStates`** has every sensor, and is called every `pollInterval`, not when
  someone looks. Set it by the vendor's limits.
- **`subscribe`** is for vendors that push. It gives the whole new state of what
  changed, so that a push doesn't cost a request. `getStates` is still polled, as
  pushes get lost, and a reading that stays the same has to be confirmed or it
  becomes stale.
- **`observedAt`** is when a reading was last known to be right. If the vendor says
  when it was measured, or when the sensor last checked in, use that. If it only
  has the current value, use the time of the request while the sensor is
  reachable, and keep the last time while it isn't.
- **Leave out a measure** that has no value. Don't use 0 for it.
- **Motion that has a start but no end** is `detected` for as long as the vendor
  suggests, and then only has `lastDetectedAt`. The provider keeps that time, and
  calls `onChange` for the end too.

## Entities

The vendor's own catalog module makes the entities, with `createSensorEntity`, so
that those of every vendor look the same:

```ts
createSensorEntity({
  provider: 'acme', // the `id` of the provider
  id: device.id,
  title: device.name,
  measures: ['temperature', 'motion'],
  owner: 'group:default/home',
});
```

The name is made from the ID, so renaming a sensor keeps its entity. Readings never
go in the catalog.

For a thermostat or a camera, make an entity with a type of its own, and give it
the annotation, with `stringifySensorId`, and `spec.measures`.

## Without a vendor

`FakeSensorProvider` has sensors for tests and local development: one that measures
everything, one for temperature and humidity, one for motion, one that can't be
reached and one whose readings are stale. Their IDs are in `FAKE_SENSOR`.

```ts
import {
  FAKE_SENSOR,
  FakeSensorProvider,
} from '@beverts312/backstage-plugin-sensors-node/testUtils';

const fake = new FakeSensorProvider(); // add it with `addProvider`, as any other
fake.set(FAKE_SENSOR.all, { temperature: 30, motion: true }); // pushes it at once
fake.set(FAKE_SENSOR.climate, { reachable: false });
```

Each instance has its own sensors, so tests can run in parallel. With
`driftEveryMs`, readings change by themselves, except for a sensor that was `set`.
Other sensors can be given as `sensors`.

There is no config or module that turns it on, so a backend only has it if its code
adds it. [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-sensors)
does.

## What vendors offer

The contract was checked against the documented APIs of three vendors in December
2026, without trying them on devices.

| Measure     | UniFi Protect                 | Ring                                                 | Nest               |
| ----------- | ----------------------------- | ---------------------------------------------------- | ------------------ |
| Temperature | Sensors, °C                   | Temperature/humidity sensor, air quality monitor, °C | Thermostats, °C    |
| Humidity    | Sensors, %                    | The same, %                                          | Thermostats, %     |
| Light       | Sensors, lux                  | No                                                   | No                 |
| Motion      | Sensors, floodlights, cameras | Motion sensors, cameras, doorbells                   | Cameras, doorbells |

|                | UniFi Protect     | Ring                                 | Nest                                        |
| -------------- | ----------------- | ------------------------------------ | ------------------------------------------- |
| **Poll**       | `GET /v1/sensors` | `GET /v1/devices?include=status`     | `devices.list`, without motion              |
| **Push**       | WebSocket         | Webhook, for events but not readings | Google Cloud Pub/Sub                        |
| **Limit**      | None documented   | 100 requests a second for an app     | Sandbox: `devices.list` 5 times a minute    |
| **Reachable**  | `state`           | `online`                             | Thermostats only                            |
| **Time**       | Of motion only    | `reported_at`, the last check-in     | Of events only                              |
| **Motion end** | Yes               | Motion sensors: only in the status   | Only with an `eventThreadState`, as `ENDED` |

### UniFi Protect

The [official API](https://developer.ui.com/protect/v7.4.120/gettingstarted) of the
console on the local network, with an API key.

- `GET /v1/sensors` has everything in one request: `stats.temperature`,
  `stats.humidity` and `stats.light`, whose `value` may be `null`,
  `isMotionDetected` and `motionDetectedAt`. `featureFlags` says what a sensor can
  measure, for `spec.measures`.
- `/v1/subscribe/devices` pushes changes of devices, and `/v1/subscribe/events`
  motion.
- A floodlight has its motion in `GET /v1/lights`. A camera's is only in events, so
  the provider has to remember it.

### Ring

The [partner API](https://developer.amazon.com/docs/ring/api-documentation.html), in
the cloud, with OAuth for a registered app.

- **Sensors paired over Z-Wave aren't in it**, such as those of a Ring Alarm base
  station. Those over Amazon Sidewalk are.
- The status has `temperature`, `humidity` and `motion_detection.detected`. Readings
  may be as old as an hour, so the limit for stale readings has to be longer.
  `reported_at` is `null` or 1970 for a sensor that never checked in, so leave out
  its readings.
- Webhooks tell of motion and of crossed thresholds, not of each new reading. They
  need a public URL. Ring says to treat the status as the authority, so polling
  alone also works.
- Camera motion is only an event. Skip `motion_detected` with the `sub_type`
  `glass_break`, which isn't motion.
- `ring-client-api` is an unofficial library that signs in as a user. It knows the
  motion and temperature sensors of Ring Alarm, but Ring doesn't document what it
  uses.

### Nest

The [Smart Device Management API](https://developers.google.com/nest/device-access/traits),
in the cloud, with OAuth and a Device Access project.

- Thermostats have `ambientTemperatureCelsius` and `ambientHumidityPercent`. The
  separate temperature sensors aren't among the documented devices.
- Every change is pushed, with the new value. Events may arrive out of order, so
  compare their `timestamp`.
- Motion is only an event, and repeats of it are
  [left out for a while](https://developers.google.com/nest/device-access/api/events).
  So the provider has to remember it, and nothing is known of it after a restart.
- [The limits](https://developers.google.com/nest/device-access/project/limits) are
  for each project and user. Polling once a minute is well within them.
- The Pub/Sub topic has to be your own. Google said it would stop hosting them on
  November 30, 2026.

### What this changed in the contract

- `pollInterval` is set by each provider, as the limits differ this much.
- `subscribe` gives states and not only IDs. With IDs, a burst of motion would use
  up Nest's limit, and asking again wouldn't say anything about motion.
- `observedAt` may be the time that a value was confirmed, as Protect and Nest don't
  say when it was measured.
- `lastDetectedAt` stands on its own, for motion that has no known end.
