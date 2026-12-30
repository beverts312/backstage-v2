# @beverts312/backstage-plugin-sensors-node

A node library for adding the sensors of a vendor to the sensors plugin: the
contract for reading them, and the entities to make for them. What a sensor
measures and in which unit is in [sensors-common](../sensors-common/README.md).

[Nest](../sensors-backend-module-nest/README.md) and
[Ring](../sensors-backend-module-ring/README.md) are real vendors that use it. A change
that breaks providers is named as such in the changelog.

## Adding a vendor

This goes from nothing to a sensor on the floor plan of a room, for a made-up vendor
called Acme. You need the [sensors plugin](../sensors/README.md#installation) and, for
the plan, [places](../places/README.md#installation).

A vendor has two backend modules, as readings and entities are separate: one tells the
sensors backend what is measured now, and one tells the catalog which sensors there are.
Both ask the vendor, so what does that is in a library of its own. In your Backstage
repository, make all three:

```sh
yarn new --select node-library --option name=acme-node
yarn new --select backend-plugin-module --option pluginId=sensors --option moduleId=acme \
  --option pluginPackage=@beverts312/backstage-plugin-sensors-backend
yarn new --select backend-plugin-module --option pluginId=catalog --option moduleId=acme
```

The package names below are what these commands make by default. If yours differ, they are
in each `package.json`. Then add what the modules need:

```sh
yarn --cwd plugins/sensors-backend-module-acme add \
  @beverts312/backstage-plugin-sensors-node @internal/acme-node
yarn --cwd plugins/catalog-backend-module-acme add \
  @beverts312/backstage-plugin-sensors-node @internal/acme-node @backstage/plugin-catalog-node
```

### 1. Ask the vendor

An API key belongs in the config of your backend, marked with `@visibility secret` in its
schema.

```ts
// packages/acme-node/src/index.ts
export interface AcmeDevice {
  id: string;
  name: string;
  online: boolean;
  celsius: number;
}

export async function listDevices(): Promise<AcmeDevice[]> {
  const response = await fetch('https://acme.example/api/devices');
  if (!response.ok) {
    throw new Error(`Acme answered with ${response.status}`);
  }
  return response.json();
}
```

### 2. Provide the readings

```ts
// plugins/sensors-backend-module-acme/src/module.ts
import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  SensorProvider,
  sensorsExtensionPoint,
} from '@beverts312/backstage-plugin-sensors-node';
import { listDevices } from '@internal/acme-node';

const provider: SensorProvider = {
  id: 'acme',
  pollInterval: { minutes: 1 },
  async getStates() {
    const devices = await listDevices();
    const observedAt = new Date().toISOString();
    return new Map(
      devices.map(({ id, online, celsius }) => [
        id,
        {
          reachable: online,
          readings: online
            ? { temperature: { value: celsius, observedAt } }
            : {},
        },
      ]),
    );
  },
};

export const sensorsModuleAcme = createBackendModule({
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
  someone looks. Set it by the vendor's limits. If the vendor can't be asked, let it
  throw: the last readings stay, and the sensors show as unreachable.
- **If something else already asks the vendor**, such as a plugin that controls its
  devices, use what that knows, as
  [Nest](../sensors-backend-module-nest/src/createNestSensorProvider.ts) does. Then
  polling costs no requests. `observedAt` is when that was last right, and not the time
  of the poll.
- **`subscribe`** is for vendors that push. It gives the whole new state of what
  changed, so that a push doesn't cost a request. `getStates` is still polled, as
  pushes get lost, and a reading that stays the same has to be confirmed or it
  becomes stale.
- **`observedAt`** is when a reading was last known to be right. If the vendor says
  when it was measured, or when the sensor last checked in, use that. If it only
  has the current value, use the time of the request while the sensor is
  reachable, and keep the last reading and its time while it isn't. The example leaves
  the reading out instead, which is simpler.
- **Leave out a measure** that has no value. Don't use 0 for it, and don't say that a
  door is closed or a floor is dry unless the vendor does.
- **Units** are °C, % and lux. For a vendor that has °F, there is
  `fahrenheitToCelsius` in [sensors-common](../sensors-common/README.md#readings).
- **Motion that has a start but no end** is `detected` for as long as the vendor
  suggests, and then only has `lastDetectedAt`. The provider keeps that time, and
  calls `onChange` for the end too.
- **A leak that has a start but no end** stays `detected` until the vendor says that it
  is over, as water doesn't go away by itself. Don't end it after a time, as for motion.
- **`contact`** is only for what opens and closes. If a sensor can be mounted on
  something else, leave it out of `measures` there.

### 3. Provide the entities

`createSensorEntity` makes those of every vendor look the same. Its `provider` and `id`
are how readings are found, so they have to be the `id` of the provider above, and a key
of the map that its `getStates` returns.

```ts
// plugins/catalog-backend-module-acme/src/module.ts
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { createSensorEntity } from '@beverts312/backstage-plugin-sensors-node';
import { listDevices } from '@internal/acme-node';

export const catalogModuleAcme = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'acme',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, scheduler }) {
        const schedule = scheduler.createScheduledTaskRunner({
          frequency: { hours: 1 },
          timeout: { minutes: 1 },
        });
        catalog.addEntityProvider({
          getProviderName: () => 'acme',
          connect: connection =>
            schedule.run({
              id: 'acme:sync',
              fn: async () => {
                // If this throws, the entities stay as they are.
                const devices = await listDevices();
                await connection.applyMutation({
                  type: 'full',
                  entities: devices.map(({ id, name }) => ({
                    locationKey: 'acme',
                    entity: createSensorEntity({
                      provider: 'acme',
                      id,
                      title: name,
                      measures: ['temperature'],
                      owner: 'group:default/home', // one that you have
                    }),
                  })),
                });
              },
            }),
        });
      },
    });
  },
});
```

The entity's name is made from the ID, so renaming a sensor keeps its entity. Readings
never go in the catalog, as everyone can read it and they change all the time.

For a thermostat or a camera, make an entity with a type of its own, and give it
the annotation, with `stringifySensorId`, and `spec.measures`.

### 4. Install both

`yarn new` has already added both modules to your backend. If it didn't, do it by hand:

```ts
// packages/backend/src/index.ts
backend.add(import('@internal/backstage-plugin-sensors-backend-module-acme'));
backend.add(import('@internal/backstage-plugin-catalog-backend-module-acme'));
```

Restart the backend. Each sensor now has a page in the catalog, with a card that shows its
readings to those who [may see them](../sensors/README.md#who-may-see-readings).

### 5. Put a sensor in a room

A device with the ID `kitchen-1` has the entity `acme-sensor-kitchen-1`. As it is
generated, list it in the [`contents` of the room](../places/README.md#putting-things-in-it):

```yaml
contents:
  - ref: resource:default/acme-sensor-kitchen-1
    position: { x: 2, y: 3 } # leave it out if you didn't measure
```

Open the **Floor plan** tab of the building, and pick **Temperature**. The room has the
color and value of the sensor, in 2D and 3D, and nothing else has to know about Acme.

### If there is no reading

Ask the [API](../sensors-backend/README.md#api) for the entity. Its `reason` says which
part doesn't fit: `no-provider` if the first part of the annotation isn't the `id` of an
installed provider, and `unknown-sensor` if `getStates` has no sensor with the rest of
it. If the sensor is there but shows as unreachable, the provider failed, and the log of
the backend says why.

## Without a vendor

`FakeSensorProvider` has sensors for tests and local development: one that measures
temperature, humidity, light and motion, one for temperature and humidity, one for motion,
one on a door, one for leaks, one that can't be reached and one whose readings are stale. Their IDs are in `FAKE_SENSOR`.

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

| Measure     | UniFi Protect                            | Ring                                                 | Nest               |
| ----------- | ---------------------------------------- | ---------------------------------------------------- | ------------------ |
| Temperature | Sensors, °C                              | Temperature/humidity sensor, air quality monitor, °C | Thermostats, °C    |
| Humidity    | Sensors, %                               | The same, %                                          | Thermostats, %     |
| Light       | Sensors, lux                             | No                                                   | No                 |
| Motion      | Sensors, floodlights, cameras            | Motion sensors, cameras, doorbells                   | Cameras, doorbells |
| Contact     | Sensors on a door, window or garage door | Not checked                                          | No                 |
| Leak        | Sensors that can detect water            | Not checked                                          | No                 |

|                | UniFi Protect     | Ring                                 | Nest                                        |
| -------------- | ----------------- | ------------------------------------ | ------------------------------------------- |
| **Poll**       | `GET /v1/sensors` | `GET /v1/devices?include=status`     | `devices.list`, without motion              |
| **Push**       | WebSocket         | Webhook, for events but not readings | Google Cloud Pub/Sub                        |
| **Limit**      | None documented   | 100 requests a second for an app     | Sandbox: `devices.list` 5 times a minute    |
| **Reachable**  | `state`           | `online`                             | Thermostats only                            |
| **Time**       | Of motion only    | `reported_at`, the last check-in     | Of events only                              |
| **Motion end** | Yes               | Cameras: no. Sensors: in the status  | Only with an `eventThreadState`, as `ENDED` |

### UniFi Protect

The [official API](https://developer.ui.com/protect/v7.4.120/gettingstarted) of the
console on the local network, with an API key.

- `GET /v1/sensors` has everything in one request: `stats.temperature`,
  `stats.humidity` and `stats.light`, whose `value` may be `null`,
  `isMotionDetected` and `motionDetectedAt`. `featureFlags` says what a sensor can
  measure, for `spec.measures`.
- `/v1/subscribe/devices` pushes changes of devices, and `/v1/subscribe/events`
  motion.
- `isOpened` and `openStatusChangedAt` are for `contact`, if `mountType` is `door`,
  `window` or `garage`. `isOpened` may be `null`.
- A leak has `leakDetectedAt` and `externalLeakDetectedAt`, and a `sensorWaterLeak` event
  with a start and an end, but no field that says whether there is one now. When the
  times are cleared isn't documented.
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
- Camera motion is only an event, with a start but no end; tried with real cameras. It came 0.5 to
  4 seconds after the motion. Skip `motion_detected` with the `sub_type` `glass_break`, which
  isn't motion.
- [Its module](../sensors-backend-module-ring/README.md) only has doorbells and cameras. It takes any
  event as a sign that they still come in, so that a reading becomes stale if they don't.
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

The first real provider, [Nest](../sensors-backend-module-nest/README.md), needed no other
change. It did show that the time of the last request isn't enough for `observedAt`: with
events, Google is only asked once an hour, and no event means that nothing changed.
