# @beverts312/backstage-plugin-smart-home-node

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-smart-home-common@0.3.1

## 0.3.0

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0

## 0.2.0

### Minor Changes

- [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc) Thanks [@beverts312](https://github.com/beverts312)! - Everyone who asks for a snapshot of the same camera within 5 seconds gets the same image, so many at once are one request to the vendor. Each is still checked and in the audit log. What isn't an image, or is over 20 MB, isn't passed on. A `DeviceError` can have the status 503, for a device that is offline.

### Patch Changes

- [`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44) Thanks [@beverts312](https://github.com/beverts312)! - The `vendor` of `createDeviceEntity` is optional, for devices whose vendor isn't known.

- [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161) Thanks [@beverts312](https://github.com/beverts312)! - The state of a device of the type `recorder` takes `smart-home.camera.read`. Before, everyone who may see lights could see it.
- Updated dependencies [[`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746)]:
  - @beverts312/backstage-plugin-smart-home-common@0.2.0

## 0.1.0

### Minor Changes

- [`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955) Thanks [@beverts312](https://github.com/beverts312)! - Add `smart-home-backend`, one API to see and control the devices of every vendor. It has permissions and
  audit events for each capability, live updates, snapshots and live video of cameras, and the actions
  `smart-home:get-state` and `smart-home:set-state`. Vendors connect to it with a `DeviceProvider`, by
  the extension point in `smart-home-node`. `smart-home-common` has the client.

- [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-smart-home`, which checks `Device` entities and adds their relations, and
  `smart-home-node`, with an entity provider that the catalog modules of all vendors can share.

- [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Govee lights are now devices of the smart home plugin. `smart-home-backend-module-govee`
  connects them, and replaces `govee`, `govee-backend` and `govee-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-govee`, and remove the three old packages. The settings in
    `govee` stay the same.
  - Lights are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go
    away by themselves. Put the new ones in their rooms again.
  - `smart-home.light.control` is needed to control them, instead of `govee.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `govee:set-state`.
  - `GoveeEntityProvider` is now `createGoveeEntityProvider`.

  The page of a device shows its ID, and its Bluetooth MAC address if that is known. A `DeviceProvider` can
  say why a single device has no state, and `readDeviceCatalogConfig` takes a default frequency.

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

- [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5) Thanks [@beverts312](https://github.com/beverts312)! - The README of `smart-home-node` has a guide to adding a vendor, from nothing to a lamp on the smart home page.
  That of `smart-home` has how to switch from the old plugins.

- [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Ring doorbells and cameras are now devices of the smart home plugin. `smart-home-backend-module-ring`
  connects them. The Ring plugins stay, for the account, events and exports.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its backend and
    `smart-home-backend-module-ring`. The linked account stays.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by themselves.
    Put the new ones in their rooms again.
  - `smart-home.camera.read` replaces `ring.event.read`, and `smart-home.camera.view` replaces `ring.media.read`. In the
    policy, `smartHome.admins` and `smartHome.access.camera` replace `ring.readers`, and `ring.admins` only export and
    link the account. To export also takes `smart-home.camera.read`.
  - The last snapshot and live video are in the smart home API, and `smartHome.live.stunServers` replaces
    `ring.live.stunServers`. The snapshot on a floor plan is only shown on request. The Ring API still has the snapshots
    of events, with `at`.
  - The list of devices on `/ring` is on the smart home page.
  - `RingEntityProvider` is now `createRingEntityProvider`, and `isRingDevice` and `getRingDeviceId` are for a `Device`.

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
