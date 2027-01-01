# @beverts312/backstage-plugin-catalog-backend-module-places

## 0.5.0

### Patch Changes

- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1)]:
  - @beverts312/backstage-plugin-places-common@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2)]:
  - @beverts312/backstage-plugin-places-common@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-places-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8)]:
  - @beverts312/backstage-plugin-places-common@0.2.0

## 0.1.0

### Minor Changes

- [#214](https://github.com/beverts312/backstage-v2/pull/214) [`a0cfd43`](https://github.com/beverts312/backstage-v2/commit/a0cfd43edd82106d5d27f76a6a8a835bbbb3583c) Thanks [@beverts312](https://github.com/beverts312)! - Add a catalog module for the `Place` kind. It validates buildings and rooms, and
  relates them to each other, their owners and what is in them.

- [#383](https://github.com/beverts312/backstage-v2/pull/383) [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf) Thanks [@beverts312](https://github.com/beverts312)! - A `Place` can have heights: `height` and `elevation` of a floor, `height` of a room, and `z` in the position of an item. All are optional, and don't change the plan. `places-common` has helpers to read them: `getFloorElevations`, `getRoomHeight` and `getFloorViews`.

- [#344](https://github.com/beverts312/backstage-v2/pull/344) [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3) Thanks [@beverts312](https://github.com/beverts312)! - Add outdoor places, such as a front or back yard: a `Place` with
  `spec.type: outdoor` and a building as its parent. They work as rooms do, without
  walls, and show under **Outdoors** beside the floors of the building. The UniFi
  client import can put clients in one, and names its building.

  `PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
  anything but a building for a room has to check for it.

### Patch Changes

- [#223](https://github.com/beverts312/backstage-v2/pull/223) [`65b41bc`](https://github.com/beverts312/backstage-v2/commit/65b41bce8d61fb378f036a1da37bacef883d2b09) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to adding your first building.
- Updated dependencies [[`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9), [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf), [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3)]:
  - @beverts312/backstage-plugin-places-common@0.1.0
