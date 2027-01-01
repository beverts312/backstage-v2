# @beverts312/backstage-plugin-places-common

## 0.5.0

### Minor Changes

- [`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1) Thanks [@beverts312](https://github.com/beverts312)! - Export `addressLines` from places-common, which writes an address as on an envelope.

## 0.4.0

### Minor Changes

- [`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74) Thanks [@beverts312](https://github.com/beverts312)! - The floor plan can be filtered by type and vendor, in 2D, 3D and the list, with buttons to
  hide and show everything. The annotation `places.beverts312.io/vendor` says who makes
  something that has no plugin of its own.

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- [#487](https://github.com/beverts312/backstage-v2/pull/487) [`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d) Thanks [@beverts312](https://github.com/beverts312)! - Edit where things are on a floor plan: **Edit** puts them on the plan, moves, resizes and
  turns them, and sets their height, with undo and one **Save** for all floors. It needs
  `places.layout.write`.

- [#485](https://github.com/beverts312/backstage-v2/pull/485) [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c) Thanks [@beverts312](https://github.com/beverts312)! - Keep where places and things are, and how big they are, in the database of the places
  backend instead of in entity YAML. **Import** on a building's floor plan copies what is in
  YAML, for those with the new permission `places.layout.write`. Measurements in YAML are
  deprecated, and only used for places without a layout in the database.

  The places backend now needs a database. `PlacesApi` has `getLayouts` and `saveLayouts`,
  so an implementation of your own needs them too.

- [#486](https://github.com/beverts312/backstage-v2/pull/486) [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc) Thanks [@beverts312](https://github.com/beverts312)! - Keep every version of the layout of a building. **History** on its floor plan shows earlier
  ones on the plan and restores them, and exports a layout to a file or imports one.
  `PlacesApi` has `getLayoutHistory`, `getLayoutsAt` and `restoreLayouts`, so an implementation
  of your own needs them too.

- [#477](https://github.com/beverts312/backstage-v2/pull/477) [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8) Thanks [@beverts312](https://github.com/beverts312)! - Say in which room something is from its page, such as a Nest thermostat or a light. The new
  `places-backend` changes the `contents` of the room in the catalog repo. It takes the new
  permission `places.placement.write`.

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
