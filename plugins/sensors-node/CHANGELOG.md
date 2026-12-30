# @beverts312/backstage-plugin-sensors-node

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-sensors-common@0.2.1

## 0.2.0

### Minor Changes

- [#489](https://github.com/beverts312/backstage-v2/pull/489) [`fca811f`](https://github.com/beverts312/backstage-v2/commit/fca811f23e5905b6422f66e377e9d4c0c41b0e4c) Thanks [@beverts312](https://github.com/beverts312)! - Add two measures: `contact`, whether a door or window is open, and `leak`, whether there is a water leak. The sensor card shows them, and `summarizeRoom` summarizes them. Floor plans don't show them yet. Code that handles every `Measure`, such as a `Record<Measure, …>`, has to add them.

### Patch Changes

- Updated dependencies [[`fca811f`](https://github.com/beverts312/backstage-v2/commit/fca811f23e5905b6422f66e377e9d4c0c41b0e4c)]:
  - @beverts312/backstage-plugin-sensors-common@0.2.0

## 0.1.0

### Minor Changes

- [#346](https://github.com/beverts312/backstage-v2/pull/346) [`8c4bf1d`](https://github.com/beverts312/backstage-v2/commit/8c4bf1d32c03f38566906ff30bc8bb909aa6b1c0) Thanks [@beverts312](https://github.com/beverts312)! - Add the model for sensors that measure temperature, humidity, light and motion,
  with a summary of a room, and the contract for backend modules that add the
  sensors of a vendor. The contract may change until the first vendor uses it.

- [#378](https://github.com/beverts312/backstage-v2/pull/378) [`b7d569e`](https://github.com/beverts312/backstage-v2/commit/b7d569ec0b9ed3734fd7d07c63537d43b0cf0828) Thanks [@beverts312](https://github.com/beverts312)! - Add `FakeSensorProvider` in `/testUtils`: sensors for tests and local development, whose values can be set and can drift.

### Patch Changes

- [#381](https://github.com/beverts312/backstage-v2/pull/381) [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f) Thanks [@beverts312](https://github.com/beverts312)! - Add the sensors frontend plugin: a card with live readings on the entity page of anything with a sensor, in °C or °F.

- [#461](https://github.com/beverts312/backstage-v2/pull/461) [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5) Thanks [@beverts312](https://github.com/beverts312)! - Document Nest thermostats as the first vendor, and that the contract for providers is no longer marked as unstable.

- [#456](https://github.com/beverts312/backstage-v2/pull/456) [`bb0f7b9`](https://github.com/beverts312/backstage-v2/commit/bb0f7b9085176166b588f0c83ae88b06514a60a8) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from a vendor's API to a reading on the floor plan, and say who may see readings and how to put a sensor in a room.
- Updated dependencies [[`a63befa`](https://github.com/beverts312/backstage-v2/commit/a63befa0e7a333a5b7cd509e17c74ad711618379), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f), [`8c4bf1d`](https://github.com/beverts312/backstage-v2/commit/8c4bf1d32c03f38566906ff30bc8bb909aa6b1c0), [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5), [`bb0f7b9`](https://github.com/beverts312/backstage-v2/commit/bb0f7b9085176166b588f0c83ae88b06514a60a8)]:
  - @beverts312/backstage-plugin-sensors-common@0.1.0
