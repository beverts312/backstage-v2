# @beverts312/backstage-plugin-kasa-common

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [#465](https://github.com/beverts312/backstage-v2/pull/465) [`a0bb6e9`](https://github.com/beverts312/backstage-v2/commit/a0bb6e9295860afe6a90b8e41ffbef4f1b8035fe) Thanks [@beverts312](https://github.com/beverts312)! - Add `kasa-backend`: an API to see and switch TP-Link Kasa devices, with permission checks, audit events and live updates through signals. The devices are those in the catalog with the annotation `kasa.beverts312.io/device`, and their addresses come from UniFi. `kasa-common` has the client.

- [#460](https://github.com/beverts312/backstage-v2/pull/460) [`d26070e`](https://github.com/beverts312/backstage-v2/commit/d26070eb78555efed8691e272acfd72796efa490) Thanks [@beverts312](https://github.com/beverts312)! - Add Kasa libraries. `kasa-node` has `createKasaService`, which reads the state of
  TP-Link Kasa plugs, power strips, wall switches and dimmers, and switches them
  over the local network. It is told which devices there are, and which are protected,
  so that they are never switched. `kasa-common` has the types, validation and
  annotations.

- [#462](https://github.com/beverts312/backstage-v2/pull/462) [`b794d99`](https://github.com/beverts312/backstage-v2/commit/b794d99ba88a09d048a6362cf08ff029b8fa15be) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and control Kasa devices: `kasaStateReadPermission` and `kasaStateControlPermission`.
