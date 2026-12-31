# smart-home-node

For backend modules that add the devices of a vendor to the
[smart home plugin](../smart-home-backend/README.md) and the catalog.

## Adding a vendor

This goes from nothing to a lamp that people can switch on the smart home page and on a floor plan, for a
made-up vendor called Acme. You need the
[smart home plugin](../smart-home/README.md#installation) and
[its backend](../smart-home-backend/README.md#install).

A vendor has two backend modules: one tells the smart home backend what its devices do and changes them, and
one tells the catalog which there are. Both ask the vendor, so what does that is in a library of its own. In
your Backstage repository, make all three:

```sh
yarn new --select node-library --option name=acme-node
yarn new --select backend-plugin-module --option pluginId=smart-home --option moduleId=acme \
  --option pluginPackage=@beverts312/backstage-plugin-smart-home-backend
yarn new --select backend-plugin-module --option pluginId=catalog --option moduleId=acme
```

The package names below are what these commands make by default. If yours differ, they are in each
`package.json`. Then add what the modules need:

```sh
yarn --cwd plugins/smart-home-backend-module-acme add \
  @beverts312/backstage-plugin-smart-home-node @internal/acme-node
yarn --cwd plugins/catalog-backend-module-acme add \
  @beverts312/backstage-plugin-smart-home-node @internal/acme-node @backstage/plugin-catalog-node
```

### 1. Ask the vendor

An API key belongs in the config of your backend, marked with `@visibility secret` in its schema.

```ts
// packages/acme-node/src/index.ts
import {
  DeviceDescription,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';

const API = 'https://acme.example/api/lamps';

export interface AcmeLamp {
  id: string;
  name: string;
  online: boolean;
  on: boolean;
}

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`Acme answered with ${response.status}`);
  }
  return response.json();
}

export const listLamps = () => send<AcmeLamp[]>(API);

export const switchLamp = (id: string, on: boolean) =>
  send<AcmeLamp>(`${API}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on }),
  });

/** What it is and can do. Both modules say the same. */
export const toDevice = ({ id, name }: AcmeLamp): DeviceDescription => ({
  deviceId: id,
  name,
  type: 'light',
  capabilities: { light: { brightness: false, color: false } },
});

export const toState = ({ on, online }: AcmeLamp): DeviceState => ({
  reachable: online,
  light: { on },
});
```

It also needs `@beverts312/backstage-plugin-smart-home-common`, which has
[the types](../smart-home-common/README.md#state-and-changes).

### 2. Connect it to the smart home plugin

```ts
// plugins/smart-home-backend-module-acme/src/module.ts
import { createBackendModule } from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import {
  DeviceProvider,
  smartHomeExtensionPoint,
} from '@beverts312/backstage-plugin-smart-home-node';
import { listLamps, switchLamp, toDevice, toState } from '@internal/acme-node';

const provider: DeviceProvider = {
  id: 'acme',
  title: 'Acme',
  getStatus: () => 'ok',
  listDevices: async () => (await listLamps()).map(toDevice),
  getStates: async deviceIds =>
    new Map(
      (await listLamps())
        .filter(({ id }) => deviceIds.includes(id))
        .map(lamp => [lamp.id, toState(lamp)]),
    ),
  async setState(deviceId, change) {
    if (!('light' in change) || change.light.on === undefined) {
      throw new InputError('This lamp can only be turned on and off');
    }
    return toState(await switchLamp(deviceId, change.light.on));
  },
};

export const smartHomeModuleAcme = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'acme',
  register(reg) {
    reg.registerInit({
      deps: { smartHome: smartHomeExtensionPoint },
      init: async ({ smartHome }) => smartHome.addProvider(provider),
    });
  },
});
```

This asks Acme for every request. For a vendor with limits, keep the answer for a while.
[What a provider has](#the-provider) says more.

### 3. Add the devices to the catalog

```ts
// plugins/catalog-backend-module-acme/src/module.ts
import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import {
  createDeviceEntity,
  createDeviceEntityProvider,
  readDeviceCatalogConfig,
  toDeviceEntityName,
} from '@beverts312/backstage-plugin-smart-home-node';
import { listLamps, toDevice } from '@internal/acme-node';

export const catalogModuleAcme = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'acme',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        lifecycle: coreServices.lifecycle,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, lifecycle, logger, scheduler }) {
        // `acme.catalog.owner` and `acme.catalog.schedule`, which are both optional.
        const { owner, schedule } = readDeviceCatalogConfig(
          config,
          'acme.catalog',
        );
        const provider = createDeviceEntityProvider({
          name: 'acme',
          listEntities: async () =>
            (await listLamps()).map(lamp =>
              createDeviceEntity({
                entityName: toDeviceEntityName('acme-light', lamp.id),
                provider: 'acme', // the `id` of the provider above
                vendor: 'Acme',
                device: toDevice(lamp),
                owner,
                location: 'acme:account',
              }),
            ),
          logger,
          taskRunner: scheduler.createScheduledTaskRunner(schedule),
        });
        catalog.addEntityProvider(provider);
        lifecycle.addShutdownHook(() => provider.stop());
      },
    });
  },
});
```

### 4. Install both

`yarn new` has already added both modules to your backend. If it didn't, do it by hand:

```ts
// packages/backend/src/index.ts
backend.add(
  import('@internal/backstage-plugin-smart-home-backend-module-acme'),
);
backend.add(import('@internal/backstage-plugin-catalog-backend-module-acme'));
```

Restart the backend. The lamps are on `/smart-home`, and each has an entity page with its switch, for those who
[may control lights](../smart-home-backend/README.md#permissions). Templates and AI agents can use them too.
Then [put them in rooms](../smart-home/README.md#putting-devices-in-rooms), and they are on the floor plan.

### If a device doesn't work

The page says why. If the vendor failed, the log of the backend has the reason.

| You see                           | Because                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| no device at all                  | the log says what the catalog module got, or that it kept the entities as they were |
| "The provider … is not installed" | `provider` of the entity isn't the `id` of the provider                             |
| "Acme has no device for …"        | no device in `listDevices` has the `deviceId` of the entity                         |
| no controls                       | the capability isn't in `listDevices`                                               |

## The provider

| Member        |                                                                                                                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getStatus`   | Whether it works. Must not ask the vendor each time                                                                                                                                                        |
| `listDevices` | All devices and what they can do, and optionally in which room, as `roomHint`, to [suggest it](../smart-home/README.md#putting-devices-in-rooms). Called for every request, so keep the answer for a while |
| `getStates`   | Only called when someone looks. Give an error for a device whose state can't be had                                                                                                                        |
| `setState`    | Optional. Makes a change to one capability, and gives the new state                                                                                                                                        |
| `camera`      | Optional. Snapshots, and live video if there is any                                                                                                                                                        |
| `readings`    | Optional, for sensors, with [a guide](./docs/sensors.md). **The only part that is asked for all the time**, once every `pollInterval`                                                                      |
| `subscribe`   | Optional. Tells of changes, also of those made with `setState`                                                                                                                                             |

- **The provider doesn't check permissions.** The backend does, by the capabilities in
  `listDevices`. So a device has to list each one that its state says something about.
- **Name the capabilities in a `state` event.** They decide who is told: those of `camera` and `sensor`
  only go to who may see them.
- **Users see the messages of some errors:** `DeviceError`, `InputError`, `NotFoundError`, `NotAllowedError`
  and `ConflictError`. Keep addresses and keys out of them. For any other error they only see
  that the vendor isn't available, and the log has the reason.
- **Limits are up to the provider**, such as waiting between commands, and merging those that
  wait. `queueDeviceChange` in `smart-home-common` helps with that.
- A provider has 10 seconds to answer, and 30 for a change, a snapshot or live video.
- **Snapshots** are shared for 5 seconds by the backend, so a provider doesn't have to keep them. For a camera
  that is offline, throw a `DeviceError` with the status 503.

## The entities

`createDeviceEntityProvider` keeps the catalog the same as the vendor's list. The catalog needs
[catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md) to accept devices.

- **`subscribe`** is for a vendor that tells of new devices. Otherwise they are looked for on the schedule.
- **Keep `name` and `entityName` as they are.** The catalog knows the entities of a provider by its
  name: with the same one, new entities replace the old ones, also those of another kind. The
  name of an entity is what places and other entities refer to, so never use the device's title.
- **Don't call `onChange` when a device is used**, only when one is added, removed or renamed.
- **The entities are kept** if `listEntities` throws, or gives none. If the vendor can also give
  only some, check for that in `isComplete`.
- An error is only a warning in the log if it is a `ServiceUnavailableError` or in `expectedErrors`.

## Without a vendor

`FakeSensorProvider` has sensors for tests and local development: one that measures temperature,
humidity, light and motion, one for temperature and humidity, one for motion, one on a door, one for
leaks, one that can't be reached and one whose readings are stale. Their IDs are in `FAKE_SENSOR`.

```ts
import {
  FAKE_SENSOR,
  FakeSensorProvider,
} from '@beverts312/backstage-plugin-smart-home-node/testUtils';

const fake = new FakeSensorProvider(); // add it with `addProvider`, as any other
fake.set(FAKE_SENSOR.all, { temperature: 30, motion: true }); // pushes it at once
fake.set(FAKE_SENSOR.climate, { reachable: false });
```

Each instance has its own sensors, so tests can run in parallel. With `driftEveryMs`, readings change by
themselves, except for a sensor that was `set`. Other sensors can be given as `sensors`.
