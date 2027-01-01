# @beverts312/backstage-plugin-kasa-node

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

- [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: TP-Link Kasa devices are now devices of the smart home plugin. `smart-home-backend-module-kasa`
  connects them, and replaces `kasa`, `kasa-backend` and `kasa-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-kasa`, and remove the three old packages. `kasa.pollInterval`
    stays, but `kasa.admins` is no longer used.
  - Change the entities by hand to the kind `Device`, as
    [kasa-node](https://github.com/beverts312/backstage-v2/blob/main/plugins/kasa-node/README.md#from-the-old-kasa-plugin)
    says, and allow that kind in the folders they are in. `spec.protected` replaces the annotation
    `kasa.beverts312.io/protected`, and a `Device` that still has that is refused.
  - `smart-home.switch.control` is needed to switch them, and `smart-home.light.control` for dimmers,
    instead of `kasa.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `kasa:set-state`, with `on` and `outlet` in
    `switch`, or `on` and `brightness` in `light` for dimmers.
  - The layer for floor plans is gone. The overlay of a device has its controls.
  - The import of UniFi clients takes `kasaType` instead of `isKasaDevice`, and writes a `Device`.

### Patch Changes

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-kasa-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-kasa-common@0.2.0

## 0.1.0

### Minor Changes

- [#462](https://github.com/beverts312/backstage-v2/pull/462) [`b794d99`](https://github.com/beverts312/backstage-v2/commit/b794d99ba88a09d048a6362cf08ff029b8fa15be) Thanks [@beverts312](https://github.com/beverts312)! - Add `FakeKasa` in `kasa-node/testUtils`: fake Kasa devices, for tests and local development.

- [#460](https://github.com/beverts312/backstage-v2/pull/460) [`d26070e`](https://github.com/beverts312/backstage-v2/commit/d26070eb78555efed8691e272acfd72796efa490) Thanks [@beverts312](https://github.com/beverts312)! - Add Kasa libraries. `kasa-node` has `createKasaService`, which reads the state of
  TP-Link Kasa plugs, power strips, wall switches and dimmers, and switches them
  over the local network. It is told which devices there are, and which are protected,
  so that they are never switched. `kasa-common` has the types, validation and
  annotations.

### Patch Changes

- Updated dependencies [[`a0bb6e9`](https://github.com/beverts312/backstage-v2/commit/a0bb6e9295860afe6a90b8e41ffbef4f1b8035fe), [`d26070e`](https://github.com/beverts312/backstage-v2/commit/d26070eb78555efed8691e272acfd72796efa490), [`b794d99`](https://github.com/beverts312/backstage-v2/commit/b794d99ba88a09d048a6362cf08ff029b8fa15be)]:
  - @beverts312/backstage-plugin-kasa-common@0.1.0
