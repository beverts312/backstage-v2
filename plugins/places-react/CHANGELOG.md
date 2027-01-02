# @beverts312/backstage-plugin-places-react

## 0.6.0

### Minor Changes

- [#653](https://github.com/beverts312/backstage-v2/pull/653) [`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Location and size are no longer read from the YAML of a `Place`. They are only in the places backend, so floor plans need it. **Import** is gone too.

  **Before you upgrade:**

  1. Install `@beverts312/backstage-plugin-places-backend`, if you don't have it.
  2. As someone with `places.layout.write`, open the floor plan of each building and press **Import**, if it is there. It is gone once everything is imported.

  Then every floor plan stays as it is. Without it, rooms and yards that weren't imported show as tiles, without doors, windows, heights or the positions of things, and the units are `m`. Nothing in your YAML is changed, so you can go back to the version before, import, and upgrade again.

  These fields are now ignored: `units`, `outline`, `openings`, `height`, `elevation`, `position`, `size` and `rotation`, and the `floor` of what is in a building's own `contents`. Rooms and outdoor places keep their `floor`. A place that still has ignored fields stays in the catalog, and the backend logs a warning that names them, so you can remove them afterwards.

  The import doesn't copy the `floor` of something in a building's own `contents` that has no position, size or rotation. It is then listed as on no floor, until you put it on the plan in the editor.

  In `places-common`, `getSpecLayout` is gone, `getPlaceSpec` returns no measurements, and `getIgnoredFields` is new. `PlacesProcessor` takes a logger. Update all of these packages together.

### Patch Changes

- Updated dependencies [[`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933)]:
  - @beverts312/backstage-plugin-places-common@0.6.0

## 0.5.0

### Minor Changes

- [`7c8616e`](https://github.com/beverts312/backstage-v2/commit/7c8616ebfebd3f09e4997ae42721f2cc24cafd3a) Thanks [@beverts312](https://github.com/beverts312)! - Floor plans have two more layers: open doors and windows, and leaks. They are also in the panel of a room. A
  sensor that can't be read is shown as unknown, and a room is only closed or dry if that is known of all its
  sensors.

  A layer can have a `filter`, and is then only offered in buildings and rooms with something it is about. The
  layers for what sensors measure use that. Items on a plan have the `measures` of their entity.

### Patch Changes

- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1)]:
  - @beverts312/backstage-plugin-places-common@0.5.0

## 0.4.0

### Minor Changes

- [`957bc0e`](https://github.com/beverts312/backstage-v2/commit/957bc0ed88b7ccf9791e4d557d3ebb56f2a9d69d) Thanks [@beverts312](https://github.com/beverts312)! - Clicking something on a floor plan opens an overlay, in 2D and 3D, and a double click goes to its
  page. The overlay has the last
  snapshot and live video of Ring devices, and what sensors and UniFi devices report. Other plugins
  can add theirs with the new `ItemControlsBlueprint`.

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

### Patch Changes

- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2)]:
  - @beverts312/backstage-plugin-places-common@0.4.0

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [#382](https://github.com/beverts312/backstage-v2/pull/382) [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac) Thanks [@beverts312](https://github.com/beverts312)! - A plan layer can have a `permission`, without which it isn't in the switch. Its items have the `annotations` of their entities, and its scale can say what its `middle` is.

- [#339](https://github.com/beverts312/backstage-v2/pull/339) [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161) Thanks [@beverts312](https://github.com/beverts312)! - Add `places-react`, with `PlanLayerBlueprint`, so that other plugins can show
  live data on floor plans. With any layer installed, the Floor plan tab has a
  switch for them, and `?layer=<id>` in the URL opens one. `FloorPlan` and
  `FloorPlanList` take the data as `layer`.

- [#341](https://github.com/beverts312/backstage-v2/pull/341) [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd) Thanks [@beverts312](https://github.com/beverts312)! - Selecting a room on the floor plan of a building now opens a panel with
  everything in it, instead of leaving for the page of the room, which the panel
  links to. `?room=<name>` in the URL opens it. Other plugins can add sections to it
  with `RoomSectionBlueprint`.
