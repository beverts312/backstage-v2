---
'@beverts312/backstage-plugin-smart-home': minor
'@beverts312/backstage-plugin-smart-home-backend': minor
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-smart-home-node': minor
'@beverts312/backstage-plugin-smart-home-react': minor
'@beverts312/backstage-plugin-catalog-backend-module-nest': minor
'@beverts312/backstage-plugin-catalog-backend-module-ring': minor
'@beverts312/backstage-plugin-places': patch
'@beverts312/backstage-plugin-nest-node': patch
'@beverts312/backstage-plugin-ring': patch
---

**BREAKING**: The smart home plugin replaces the sensors plugin. The packages `sensors`, `sensors-backend`,
`sensors-common`, `sensors-node` and `sensors-backend-module-nest` get no more releases.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home) and its backend,
  and remove the old packages. The card, the layers on floor plans and the readings of a room look the same.
- `smart-home.sensor.read` replaces `sensors.reading.read`. In the config, `smartHome.access.sensor.readers` and
  `smartHome.admins` replace `sensors.readers` and `sensors.admins`, `smartHome.staleAfter` replaces
  `sensors.staleAfter`, and `smartHome.temperatureUnit` replaces `sensors.temperatureUnit`.
- Sensors are entities of kind `Device`, with their provider and ID in `spec`. The annotation
  `sensors.beverts312.io/id` is no longer used. Entities that you wrote by hand have to be changed.
- What a sensor measures comes from its provider. To leave a measure out of `spec.measures` no longer hides it.
- Links to a floor plan with a layer have `?layer=smart-home/temperature` instead of `?layer=sensors/temperature`.
- A `SensorProvider` is now a `DeviceProvider` with `readings`, and `createDeviceEntity` replaces
  `createSensorEntity`. `smart-home-node` has a
  [guide](https://github.com/beverts312/backstage-v2/blob/main/plugins/smart-home-node/docs/sensors.md), and
  `FakeSensorProvider` in `/testUtils`.

`POST /devices/by-refs` can now be asked for only some `capabilities`, and devices with readings have
`staleAfterMs`.
