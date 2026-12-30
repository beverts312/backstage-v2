# @beverts312/backstage-plugin-govee-node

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
