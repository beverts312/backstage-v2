# smart-home-node

For backend modules that add the devices of a vendor to the smart home plugin and the
catalog. The plugin is being built in
[#561](https://github.com/beverts312/backstage-v2/issues/561).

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
