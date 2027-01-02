# @beverts312/backstage-plugin-smart-home-react

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-smart-home-common@0.3.1

## 0.3.0

### Patch Changes

- [`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df) Thanks [@beverts312](https://github.com/beverts312)! - A device says when someone last opened or moved it, in `diagnostics.tamperedAt`. That is a warning, and under **Needs attention**, for 24 hours, as UniFi Protect keeps the time of it.
- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0

## 0.2.0

### Minor Changes

- [`3caa494`](https://github.com/beverts312/backstage-v2/commit/3caa49423b5d4b110994121301534b2ae848e1d7) Thanks [@beverts312](https://github.com/beverts312)! - The card of a device has its model and what a sensor is mounted on, and that of a bridge or recorder has its devices. The text for a snapshot has the name of the camera. If there is no snapshot or live video as the device is offline, it no longer says that the page updates.

### Patch Changes

- Updated dependencies [[`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746)]:
  - @beverts312/backstage-plugin-smart-home-common@0.2.0

## 0.1.0

### Minor Changes

- [`00ca3c3`](https://github.com/beverts312/backstage-v2/commit/00ca3c3dac919229ac71d5374cbd4057fe4ae492) Thanks [@beverts312](https://github.com/beverts312)! - Add `smart-home`, with one page for the devices of every vendor. They can be grouped and filtered by room,
  type, vendor and state. Each `Device` also has its controls on its entity page and on floor
  plans. In `smart-home-react`, devices of the same provider are now asked for in one request.

- [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d) Thanks [@beverts312](https://github.com/beverts312)! - Add `smart-home-react`, with controls for the devices of every vendor. `DeviceControls` shows what a
  device can do and the user may see: lights, switches with outlets, thermostats, sensor readings and
  cameras with live video. `useDevice` has the live state, for controls of your own. `formatReading` and
  the temperature conversions are now in `smart-home-common`.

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

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
