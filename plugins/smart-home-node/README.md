# smart-home-node

For backend modules that add the devices of a vendor to the
[smart home plugin](../smart-home-backend/README.md) and the catalog.

## Connect to a vendor

A module of the smart home plugin adds a `DeviceProvider`:

```ts
export const smartHomeModuleAcme = createBackendModule({
  pluginId: 'smart-home',
  moduleId: 'acme',
  register(reg) {
    reg.registerInit({
      deps: { acme: acmeServiceRef, smartHome: smartHomeExtensionPoint },
      async init({ acme, smartHome }) {
        smartHome.addProvider({
          id: 'acme',
          title: 'Acme',
          getStatus: () => (acme.isConfigured() ? 'ok' : 'not-configured'),
          listDevices: () => acme.listDevices(),
          getStates: deviceIds => acme.getStates(deviceIds),
          setState: (deviceId, change) => acme.setState(deviceId, change),
          subscribe: listener => acme.subscribe(listener),
        });
      },
    });
  },
});
```

| Member        |                                                                                                                                                                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getStatus`   | Whether it works. Must not ask the vendor each time                                                                                                                                                        |
| `listDevices` | All devices and what they can do, and optionally in which room, as `roomHint`, to [suggest it](../smart-home/README.md#putting-devices-in-rooms). Called for every request, so keep the answer for a while |
| `getStates`   | Only called when someone looks. Give an error for a device whose state can't be had                                                                                                                        |
| `setState`    | Optional. Makes a change to one capability, and gives the new state                                                                                                                                        |
| `camera`      | Optional. Snapshots, and live video if there is any                                                                                                                                                        |
| `readings`    | Optional, for sensors. **The only part that is asked for all the time**, once every `pollInterval`                                                                                                         |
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

## Add devices to the catalog

The catalog needs
[catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md). In the
catalog module of the vendor:

```ts
const { owner, schedule } = readDeviceCatalogConfig(config, 'acme.catalog');
const provider = createDeviceEntityProvider({
  name: 'acme',
  listEntities: async () =>
    (await acme.listDevices()).map(device =>
      createDeviceEntity({
        entityName: toDeviceEntityName(`acme-${device.type}`, device.deviceId),
        provider: 'acme',
        vendor: 'Acme',
        device,
        owner,
        location: 'acme:account',
      }),
    ),
  subscribe: onChange =>
    acme.subscribe(({ type }) => type === 'devices' && onChange()),
  expectedErrors: ['AcmeRateLimitError'],
  logger,
  taskRunner: scheduler.createScheduledTaskRunner(schedule),
});
catalog.addEntityProvider(provider);
lifecycle.addShutdownHook(() => provider.stop());
```

- **Keep `name` and `entityName` as they are.** The catalog knows the entities of a provider by its
  name: with the same one, new entities replace the old ones, also those of another kind. The
  name of an entity is what places and other entities refer to, so never use the device's title.
- **Don't call `onChange` when a device is used**, only when one is added, removed or renamed.
- **The entities are kept** if `listEntities` throws, or gives none. If the vendor can also give
  only some, check for that in `isComplete`.
- An error is only a warning in the log if it is a `ServiceUnavailableError` or in `expectedErrors`.
