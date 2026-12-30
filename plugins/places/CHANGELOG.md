# @beverts312/backstage-plugin-places

## 0.3.0

### Minor Changes

- [`abb0e7a`](https://github.com/beverts312/backstage-v2/commit/abb0e7a596aef6acf5c7eabef6acc7effdd02a72) Thanks [@beverts312](https://github.com/beverts312)! - The floor plan has a full screen mode, with its list and the switches for the floor, layer and view.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-places-common@0.3.0
  - @beverts312/backstage-plugin-places-react@0.3.0

## 0.2.0

### Minor Changes

- [#487](https://github.com/beverts312/backstage-v2/pull/487) [`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d) Thanks [@beverts312](https://github.com/beverts312)! - Edit where things are on a floor plan: **Edit** puts them on the plan, moves, resizes and
  turns them, and sets their height, with undo and one **Save** for all floors. It needs
  `places.layout.write`.

- [#474](https://github.com/beverts312/backstage-v2/pull/474) [`bad1cd7`](https://github.com/beverts312/backstage-v2/commit/bad1cd7e4da003007fc9ea7eed17504e49859167) Thanks [@beverts312](https://github.com/beverts312)! - Hide the list beside a floor plan with a button, which gives the plan its space.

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

- [`7748f39`](https://github.com/beverts312/backstage-v2/commit/7748f39d6b8250438dcaf97ae725d09ead72448f) Thanks [@beverts312](https://github.com/beverts312)! - Make the plan on the Floor plan tab taller in 2D and 3D, by the height of the window.

### Patch Changes

- [`dfa15f7`](https://github.com/beverts312/backstage-v2/commit/dfa15f7a553b1ff57e5caf232dda071d7a18a9e9) Thanks [@beverts312](https://github.com/beverts312)! - Document how to open places on their floor plan instead of the overview.
- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8)]:
  - @beverts312/backstage-plugin-places-common@0.2.0
  - @beverts312/backstage-plugin-places-react@0.2.0

## 0.1.0

### Minor Changes

- [#452](https://github.com/beverts312/backstage-v2/pull/452) [`eec3c3c`](https://github.com/beverts312/backstage-v2/commit/eec3c3cc2e598c33846bb95e12db37506e97d6a2) Thanks [@beverts312](https://github.com/beverts312)! - Show plan layers in 3D too: colors on the floors of rooms and on items, values that face the viewer, and the legend. An update leaves the camera where it is.

- [#408](https://github.com/beverts312/backstage-v2/pull/408) [`1a7b635`](https://github.com/beverts312/backstage-v2/commit/1a7b6350ad13672428b7b9c5fb0781ec26d92fbd) Thanks [@beverts312](https://github.com/beverts312)! - Show floors, whole buildings and rooms in 3D, if they have heights. 3D comes first where there are, with a switch to 2D that is remembered. It is only downloaded when it is shown, and 2D is still there without WebGL.

- [#220](https://github.com/beverts312/backstage-v2/pull/220) [`507c272`](https://github.com/beverts312/backstage-v2/commit/507c272356d64d6bd8af5c87739a3bc397e9d294) Thanks [@beverts312](https://github.com/beverts312)! - Add a card and a **Floor plan** tab to the entity pages of buildings and rooms.

- [#219](https://github.com/beverts312/backstage-v2/pull/219) [`30b31ad`](https://github.com/beverts312/backstage-v2/commit/30b31ad89285674665ae18cab8771cf41f195295) Thanks [@beverts312](https://github.com/beverts312)! - Add `FloorPlan`, which draws a floor or room to scale with what is in it, and
  `FloorPlanList`, which has the same as a list.

- [#382](https://github.com/beverts312/backstage-v2/pull/382) [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac) Thanks [@beverts312](https://github.com/beverts312)! - A plan layer can have a `permission`, without which it isn't in the switch. Its items have the `annotations` of their entities, and its scale can say what its `middle` is.

- [#223](https://github.com/beverts312/backstage-v2/pull/223) [`65b41bc`](https://github.com/beverts312/backstage-v2/commit/65b41bce8d61fb378f036a1da37bacef883d2b09) Thanks [@beverts312](https://github.com/beverts312)! - Add a **Located in** card to everything that is in a building or room, which
  points it out on the floor plan. `FloorPlan` has a new `highlighted` prop.

- [#344](https://github.com/beverts312/backstage-v2/pull/344) [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3) Thanks [@beverts312](https://github.com/beverts312)! - Add outdoor places, such as a front or back yard: a `Place` with
  `spec.type: outdoor` and a building as its parent. They work as rooms do, without
  walls, and show under **Outdoors** beside the floors of the building. The UniFi
  client import can put clients in one, and names its building.

  `PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
  anything but a building for a room has to check for it.

- [#339](https://github.com/beverts312/backstage-v2/pull/339) [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161) Thanks [@beverts312](https://github.com/beverts312)! - Add `places-react`, with `PlanLayerBlueprint`, so that other plugins can show
  live data on floor plans. With any layer installed, the Floor plan tab has a
  switch for them, and `?layer=<id>` in the URL opens one. `FloorPlan` and
  `FloorPlanList` take the data as `layer`.

- [#341](https://github.com/beverts312/backstage-v2/pull/341) [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd) Thanks [@beverts312](https://github.com/beverts312)! - Selecting a room on the floor plan of a building now opens a panel with
  everything in it, instead of leaving for the page of the room, which the panel
  links to. `?room=<name>` in the URL opens it. Other plugins can add sections to it
  with `RoomSectionBlueprint`.

- [#343](https://github.com/beverts312/backstage-v2/pull/343) [`b6c2f2a`](https://github.com/beverts312/backstage-v2/commit/b6c2f2a95e55dd308b01bed68ea32abb25c36b1b) Thanks [@beverts312](https://github.com/beverts312)! - Rooms without an outline now show as tiles on the Floor plan tab, below the plan,
  or in place of it if no room is measured. Tiles have the same layers and open the
  same panel as rooms on the plan. `RoomTiles` is exported for use elsewhere.

### Patch Changes

- [#223](https://github.com/beverts312/backstage-v2/pull/223) [`65b41bc`](https://github.com/beverts312/backstage-v2/commit/65b41bce8d61fb378f036a1da37bacef883d2b09) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to adding your first building.

- [#466](https://github.com/beverts312/backstage-v2/pull/466) [`966afb7`](https://github.com/beverts312/backstage-v2/commit/966afb7b1d4d763d19f661184f7e3edb5190bb16) Thanks [@beverts312](https://github.com/beverts312)! - Give outlets and dimmers an icon on floor plans.

- [#456](https://github.com/beverts312/backstage-v2/pull/456) [`bb0f7b9`](https://github.com/beverts312/backstage-v2/commit/bb0f7b9085176166b588f0c83ae88b06514a60a8) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from a vendor's API to a reading on the floor plan, and say who may see readings and how to put a sensor in a room.
- Updated dependencies [[`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9), [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf), [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac), [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3), [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161), [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd)]:
  - @beverts312/backstage-plugin-places-common@0.1.0
  - @beverts312/backstage-plugin-places-react@0.1.0
