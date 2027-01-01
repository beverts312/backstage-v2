# @beverts312/backstage-plugin-places-backend

## 0.5.0

### Patch Changes

- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1)]:
  - @beverts312/backstage-plugin-places-common@0.5.0

## 0.4.0

### Minor Changes

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

### Patch Changes

- [#558](https://github.com/beverts312/backstage-v2/pull/558) [`6bf2488`](https://github.com/beverts312/backstage-v2/commit/6bf24885213b2f2ed596d4dcc261b5dcfb147dd5) Thanks [@beverts312](https://github.com/beverts312)! - Rooms and outdoor places can be drawn, moved and reshaped on the floor plan of a building, by
  dragging or with exact numbers. They snap to each other and to a grid.

- [#560](https://github.com/beverts312/backstage-v2/pull/560) [`f8b6806`](https://github.com/beverts312/backstage-v2/commit/f8b68069b0ad4152d1a8f0b9bad099f6d34ff6d7) Thanks [@beverts312](https://github.com/beverts312)! - The guide to a first building draws it in the editor. Measurements in YAML are only for apps
  without the backend.

- [`b681376`](https://github.com/beverts312/backstage-v2/commit/b6813766e17b47ff96e1f3c872a1dc4a4ec71ce5) Thanks [@beverts312](https://github.com/beverts312)! - Doors, windows, heights and units can be edited on the floor plan of a building. Changing the
  units can convert all measurements.
- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2)]:
  - @beverts312/backstage-plugin-places-common@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-places-common@0.3.0

## 0.2.0

### Minor Changes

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

### Patch Changes

- [#487](https://github.com/beverts312/backstage-v2/pull/487) [`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d) Thanks [@beverts312](https://github.com/beverts312)! - Edit where things are on a floor plan: **Edit** puts them on the plan, moves, resizes and
  turns them, and sets their height, with undo and one **Save** for all floors. It needs
  `places.layout.write`.
- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8)]:
  - @beverts312/backstage-plugin-places-common@0.2.0
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.1
