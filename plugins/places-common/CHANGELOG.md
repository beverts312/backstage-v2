# @beverts312/backstage-plugin-places-common

## 0.1.0

### Minor Changes

- [#212](https://github.com/beverts312/backstage-v2/pull/212) [`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9) Thanks [@beverts312](https://github.com/beverts312)! - Add the `Place` kind for buildings and rooms: types, validation, the
  `places.beverts312.io/located-in` annotation and geometry helpers for floor
  plans.

- [#383](https://github.com/beverts312/backstage-v2/pull/383) [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf) Thanks [@beverts312](https://github.com/beverts312)! - A `Place` can have heights: `height` and `elevation` of a floor, `height` of a room, and `z` in the position of an item. All are optional, and don't change the plan. `places-common` has helpers to read them: `getFloorElevations`, `getRoomHeight` and `getFloorViews`.

- [#344](https://github.com/beverts312/backstage-v2/pull/344) [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3) Thanks [@beverts312](https://github.com/beverts312)! - Add outdoor places, such as a front or back yard: a `Place` with
  `spec.type: outdoor` and a building as its parent. They work as rooms do, without
  walls, and show under **Outdoors** beside the floors of the building. The UniFi
  client import can put clients in one, and names its building.

  `PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
  anything but a building for a room has to check for it.
