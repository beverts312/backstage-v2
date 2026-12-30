# @beverts312/backstage-plugin-kasa-node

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
