# @beverts312/backstage-plugin-govee-node

## 0.3.2

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746)]:
  - @beverts312/backstage-plugin-smart-home-common@0.2.0

## 0.3.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-govee-common@0.2.0
  - @beverts312/backstage-plugin-lights-common@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-lights-common@0.2.0
  - @beverts312/backstage-plugin-govee-common@0.1.1

## 0.1.0

### Minor Changes

- [#247](https://github.com/beverts312/backstage-v2/pull/247) [`9ce5387`](https://github.com/beverts312/backstage-v2/commit/9ce5387a729d02cdd4e4d86f87931418b36d3c8e) Thanks [@beverts312](https://github.com/beverts312)! - Add `FakeGovee` in `govee-node/testUtils`: a fake of Govee's cloud, for tests and local development.

- [#245](https://github.com/beverts312/backstage-v2/pull/245) [`7aa3680`](https://github.com/beverts312/backstage-v2/commit/7aa3680978f9745ff6d82589b12ff0766b5a349a) Thanks [@beverts312](https://github.com/beverts312)! - Add Govee libraries. `govee-node` gives backend plugins a `goveeServiceRef`
  service that lists the lights of a Govee account, and reads and changes their
  state through Govee's cloud API, within its request limits. `govee-common` has
  the types and color conversion.

### Patch Changes

- [#259](https://github.com/beverts312/backstage-v2/pull/259) [`5bb860d`](https://github.com/beverts312/backstage-v2/commit/5bb860db056e39ee97630f4d2e0b320e9e6b7d96) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from getting an API key to running a template that sets Govee lights.
- Updated dependencies [[`5509d0d`](https://github.com/beverts312/backstage-v2/commit/5509d0de5ca762fda611a4989b6adade16cfab01), [`843b786`](https://github.com/beverts312/backstage-v2/commit/843b786236cecf6069ebd0170b2d37ac2dfb3023), [`7aa3680`](https://github.com/beverts312/backstage-v2/commit/7aa3680978f9745ff6d82589b12ff0766b5a349a), [`ebef0b7`](https://github.com/beverts312/backstage-v2/commit/ebef0b7e265739a1f69fff8a09653538fada2918), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5)]:
  - @beverts312/backstage-plugin-govee-common@0.1.0
  - @beverts312/backstage-plugin-lights-common@0.1.0
