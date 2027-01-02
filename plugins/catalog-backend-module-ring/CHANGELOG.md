# @beverts312/backstage-plugin-catalog-backend-module-ring

## 0.1.3

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ring-common@0.1.3
  - @beverts312/backstage-plugin-ring-node@0.1.3
  - @beverts312/backstage-plugin-smart-home-node@0.3.1

## 0.1.2

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ring-common@0.1.2
  - @beverts312/backstage-plugin-ring-node@0.1.2
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-ring-common@0.1.1
  - @beverts312/backstage-plugin-ring-node@0.1.1

## 0.1.0

### Minor Changes

- [`e29ed8f`](https://github.com/beverts312/backstage-v2/commit/e29ed8fb7297091a579b145c618ce7a01663a346) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-ring`, with an entity for each doorbell and camera of the linked Ring
  account. Listeners of `ringServiceRef` now also get `link` when the account can be used after a start.

- [`481398c`](https://github.com/beverts312/backstage-v2/commit/481398ce8e3eff40a2f53e56d223e6b2ab449819) Thanks [@beverts312](https://github.com/beverts312)! - Motion at Ring doorbells and cameras shows on their pages and on floor plans. Their entities have
  `spec.measures` for that.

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

- Updated dependencies [[`905b265`](https://github.com/beverts312/backstage-v2/commit/905b26575f9edac965cb80f7c398ad70902f0da9), [`e29ed8f`](https://github.com/beverts312/backstage-v2/commit/e29ed8fb7297091a579b145c618ce7a01663a346), [`a01a90f`](https://github.com/beverts312/backstage-v2/commit/a01a90ff387fff8f00a4be3d5a3b5074ebfc6a58), [`57ae6fa`](https://github.com/beverts312/backstage-v2/commit/57ae6fa5bf10cbe5214d8e6df693aa6283564d95), [`3daeeff`](https://github.com/beverts312/backstage-v2/commit/3daeefff3ab24bdca01939ee5050d398cf8a23e0), [`f7ad06a`](https://github.com/beverts312/backstage-v2/commit/f7ad06aef0983f1b14b2cb89240a8f0727b42e3e), [`e1b1b24`](https://github.com/beverts312/backstage-v2/commit/e1b1b24bee660a7096f472ccd05a9bda01caf606), [`55fef7e`](https://github.com/beverts312/backstage-v2/commit/55fef7efd57418c09ae77c31ef3e5a6bd53675e0), [`291214c`](https://github.com/beverts312/backstage-v2/commit/291214cc69c630c0662e1c6b533c8bcf8e72d9d0), [`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-ring-common@0.1.0
  - @beverts312/backstage-plugin-ring-node@0.1.0
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
