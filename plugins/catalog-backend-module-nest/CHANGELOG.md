# @beverts312/backstage-plugin-catalog-backend-module-nest

## 0.4.2

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-node@0.4.2
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-nest-node@0.4.1

## 0.4.0

### Minor Changes

- [`8aace7c`](https://github.com/beverts312/backstage-v2/commit/8aace7cf1da2b33256336709dbfe9f1b4b96cc6d) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Nest thermostats are now devices of the smart home plugin. `smart-home-backend-module-nest`
  connects them, and replaces `nest`, `nest-backend` and `nest-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-nest`, and remove the three old packages. The settings in
    `nest` stay the same, but `nest.admins` is no longer used.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
    themselves. Put the new ones in their rooms again: the rooms in the Google Home app are suggested.
  - `smart-home.thermostat.control` is needed to control them, instead of `nest.state.control`. What they
    measure is also a sensor, with `smart-home.sensor.read`.
  - Templates and agents use `smart-home:set-state` instead of `nest:set-state`, with the same inputs in
    `thermostat`.
  - `NestEntityProvider` is now `createNestEntityProvider`, and `nest-node` has the types that were in
    `nest-common`.

  The action `smart-home:set-state` takes one `temperature` for a thermostat that only heats or cools, or
  `heat` and `cool`, with their `unit`, instead of `heatCelsius` and `coolCelsius`.

- [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: The smart home plugin replaces the sensors plugin. The packages `sensors`, `sensors-backend`,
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

### Patch Changes

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`8aace7c`](https://github.com/beverts312/backstage-v2/commit/8aace7cf1da2b33256336709dbfe9f1b4b96cc6d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
  - @beverts312/backstage-plugin-nest-node@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-common@0.3.0
  - @beverts312/backstage-plugin-nest-node@0.3.0
  - @beverts312/backstage-plugin-sensors-common@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [[`fca811f`](https://github.com/beverts312/backstage-v2/commit/fca811f23e5905b6422f66e377e9d4c0c41b0e4c)]:
  - @beverts312/backstage-plugin-sensors-common@0.2.0
  - @beverts312/backstage-plugin-nest-common@0.2.0
  - @beverts312/backstage-plugin-nest-node@0.2.0

## 0.1.0

### Minor Changes

- [#352](https://github.com/beverts312/backstage-v2/pull/352) [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-nest`, which adds the thermostats of a Nest account to the catalog. `nest-common` has the annotation of those entities, `isNestThermostat` and `getNestDeviceId`.

- [#461](https://github.com/beverts312/backstage-v2/pull/461) [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5) Thanks [@beverts312](https://github.com/beverts312)! - Say in the entities of thermostats that they are sensors of temperature and humidity, for the sensors plugin.

### Patch Changes

- [#379](https://github.com/beverts312/backstage-v2/pull/379) [`806b265`](https://github.com/beverts312/backstage-v2/commit/806b265c9bdffde98c04bead26acf5221e79d091) Thanks [@beverts312](https://github.com/beverts312)! - Say in the docs why Nest Temperature Sensors aren't supported.
- Updated dependencies [[`d3d38d2`](https://github.com/beverts312/backstage-v2/commit/d3d38d272b5be6bf7b0009c5062f255db1c0df4f), [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142), [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8), [`481808e`](https://github.com/beverts312/backstage-v2/commit/481808e76102207ce72aea1d9caa052921fe61db), [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5), [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79), [`a2d3cd5`](https://github.com/beverts312/backstage-v2/commit/a2d3cd5df93a08c61a469f212fd6dd36a33c3829), [`806b265`](https://github.com/beverts312/backstage-v2/commit/806b265c9bdffde98c04bead26acf5221e79d091), [`0c3810f`](https://github.com/beverts312/backstage-v2/commit/0c3810fc1bd3e9a9efcb9f104b939341e16683c2), [`a63befa`](https://github.com/beverts312/backstage-v2/commit/a63befa0e7a333a5b7cd509e17c74ad711618379), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f), [`8c4bf1d`](https://github.com/beverts312/backstage-v2/commit/8c4bf1d32c03f38566906ff30bc8bb909aa6b1c0), [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5), [`bb0f7b9`](https://github.com/beverts312/backstage-v2/commit/bb0f7b9085176166b588f0c83ae88b06514a60a8)]:
  - @beverts312/backstage-plugin-nest-common@0.1.0
  - @beverts312/backstage-plugin-nest-node@0.1.0
  - @beverts312/backstage-plugin-sensors-common@0.1.0
