# @beverts312/backstage-plugin-govee-common

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-lights-common@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-lights-common@0.2.0

## 0.1.0

### Minor Changes

- [#252](https://github.com/beverts312/backstage-v2/pull/252) [`5509d0d`](https://github.com/beverts312/backstage-v2/commit/5509d0de5ca762fda611a4989b6adade16cfab01) Thanks [@beverts312](https://github.com/beverts312)! - Add `govee-backend`: an API to see and control Govee lights, with permission checks, audit events and live updates through signals. `govee-common` has its client.

- [#251](https://github.com/beverts312/backstage-v2/pull/251) [`843b786`](https://github.com/beverts312/backstage-v2/commit/843b786236cecf6069ebd0170b2d37ac2dfb3023) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-govee`, which adds the lights of a Govee account to the catalog. `govee-common` has the annotations of those entities, `isGoveeLight` and `getGoveeDeviceId`.

- [#245](https://github.com/beverts312/backstage-v2/pull/245) [`7aa3680`](https://github.com/beverts312/backstage-v2/commit/7aa3680978f9745ff6d82589b12ff0766b5a349a) Thanks [@beverts312](https://github.com/beverts312)! - Add Govee libraries. `govee-node` gives backend plugins a `goveeServiceRef`
  service that lists the lights of a Govee account, and reads and changes their
  state through Govee's cloud API, within its request limits. `govee-common` has
  the types and color conversion.

- [#250](https://github.com/beverts312/backstage-v2/pull/250) [`ebef0b7`](https://github.com/beverts312/backstage-v2/commit/ebef0b7e265739a1f69fff8a09653538fada2918) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and control Govee lights: `goveeStateReadPermission` and `goveeStateControlPermission`.

### Patch Changes

- Updated dependencies [[`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5)]:
  - @beverts312/backstage-plugin-lights-common@0.1.0
