# @beverts312/backstage-plugin-nest-node

## 0.4.2

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746)]:
  - @beverts312/backstage-plugin-smart-home-common@0.2.0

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

### Patch Changes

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

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-common@0.2.0

## 0.1.0

### Minor Changes

- [#354](https://github.com/beverts312/backstage-v2/pull/354) [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8) Thanks [@beverts312](https://github.com/beverts312)! - Add the Nest frontend plugin: a card with readings and controls on the entity page of Nest thermostats. Thermostats now have the `limits` that temperatures can be set to.

- [#461](https://github.com/beverts312/backstage-v2/pull/461) [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5) Thanks [@beverts312](https://github.com/beverts312)! - Add `getKnownStates` to the service, which gives what is known of all thermostats and when that was last right, without asking Google because it is old.

- [#347](https://github.com/beverts312/backstage-v2/pull/347) [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79) Thanks [@beverts312](https://github.com/beverts312)! - Add Nest libraries. `nest-node` gives backend plugins a `nestServiceRef` service
  that lists the Nest thermostats of a Google account, reads their state, and
  changes the temperature, mode and eco, through Google's official API and within
  its limits. It follows changes made elsewhere through Pub/Sub. Its `testUtils`
  export has a fake account. `nest-common` has the types, validation and
  temperature units.

### Patch Changes

- [#360](https://github.com/beverts312/backstage-v2/pull/360) [`481808e`](https://github.com/beverts312/backstage-v2/commit/481808e76102207ce72aea1d9caa052921fe61db) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from registering with Google to a template that sets your thermostats.

- [#379](https://github.com/beverts312/backstage-v2/pull/379) [`806b265`](https://github.com/beverts312/backstage-v2/commit/806b265c9bdffde98c04bead26acf5221e79d091) Thanks [@beverts312](https://github.com/beverts312)! - Say in the docs why Nest Temperature Sensors aren't supported.

- [#453](https://github.com/beverts312/backstage-v2/pull/453) [`0c3810f`](https://github.com/beverts312/backstage-v2/commit/0c3810fc1bd3e9a9efcb9f104b939341e16683c2) Thanks [@beverts312](https://github.com/beverts312)! - Read thermostats every 30 seconds until the first event comes in, so that a topic Google sends nothing to doesn't leave them up to an hour old. Warn at startup when `nest.events` is set without an account.
- Updated dependencies [[`d3d38d2`](https://github.com/beverts312/backstage-v2/commit/d3d38d272b5be6bf7b0009c5062f255db1c0df4f), [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142), [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8), [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79), [`a2d3cd5`](https://github.com/beverts312/backstage-v2/commit/a2d3cd5df93a08c61a469f212fd6dd36a33c3829)]:
  - @beverts312/backstage-plugin-nest-common@0.1.0
