# @beverts312/backstage-plugin-hue

## 0.2.0

### Minor Changes

- [#492](https://github.com/beverts312/backstage-v2/pull/492) [`3937442`](https://github.com/beverts312/backstage-v2/commit/39374428b8adf3b051bfa499f114019bc3c83e45) Thanks [@beverts312](https://github.com/beverts312)! - The devices page can group devices by room, type or brand, and filter them by name, room, brand,
  type and state.

  **Breaking:** `LightsSectionBlueprint` is replaced by `DevicesBlueprint`, which takes a hook with
  the devices instead of a component. The extensions of the plugins are now called `devices:hue`
  instead of `lights-section:hue`, and so on. Update all of these plugins together.

### Patch Changes

- Updated dependencies [[`3937442`](https://github.com/beverts312/backstage-v2/commit/39374428b8adf3b051bfa499f114019bc3c83e45), [`3937442`](https://github.com/beverts312/backstage-v2/commit/39374428b8adf3b051bfa499f114019bc3c83e45)]:
  - @beverts312/backstage-plugin-lights-react@0.3.0
  - @beverts312/backstage-plugin-live-reload-react@0.2.0
  - @beverts312/backstage-plugin-hue-common@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988)]:
  - @beverts312/backstage-plugin-lights-react@0.2.0
  - @beverts312/backstage-plugin-hue-common@0.1.1

## 0.1.0

### Minor Changes

- [#186](https://github.com/beverts312/backstage-v2/pull/186) [`76aa4a6`](https://github.com/beverts312/backstage-v2/commit/76aa4a63eeac5e518d68324dbf5352619f8703dc) Thanks [@beverts312](https://github.com/beverts312)! - Add the Hue frontend plugin, with a card to control lights, rooms and zones on
  their entity pages. `hue-common` gets the annotations that link an entity to one.

- [#189](https://github.com/beverts312/backstage-v2/pull/189) [`6a0b741`](https://github.com/beverts312/backstage-v2/commit/6a0b7417ad1e0b69f23bb79c6aa98ba53c955a9f) Thanks [@beverts312](https://github.com/beverts312)! - Add a page at `/hue` with all lights by room. `HueApi` has a new
  `listResources` method, and resources asked for at the same time are fetched
  with one request. Changes made while a page opens are no longer missed.

- [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b) Thanks [@beverts312](https://github.com/beverts312)! - Add the `lights` plugin: one page at `/lights` for the lights of all light plugins, with one filter. Plugins add a section to it with the new `LightsSectionBlueprint` of `lights-react`, as the Hue and Govee plugins now do. The page of the Hue plugin is now called Hue lights.

### Patch Changes

- [#243](https://github.com/beverts312/backstage-v2/pull/243) [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5) Thanks [@beverts312](https://github.com/beverts312)! - Add `lights-common` and `lights-react`, with the light state, validation and
  controls of the Hue plugin, so that other light plugins can use them. The Hue
  plugin now uses them too, and works as before.

- [#381](https://github.com/beverts312/backstage-v2/pull/381) [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f) Thanks [@beverts312](https://github.com/beverts312)! - `useLiveReload` is now in `@beverts312/backstage-plugin-live-reload-react`, as it isn't only for lights. It is no longer in `lights-react`.
- Updated dependencies [[`f54c5c5`](https://github.com/beverts312/backstage-v2/commit/f54c5c506ab538f5727e7e9251c90bad54e35fb4), [`76aa4a6`](https://github.com/beverts312/backstage-v2/commit/76aa4a63eeac5e518d68324dbf5352619f8703dc), [`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7), [`d0c0666`](https://github.com/beverts312/backstage-v2/commit/d0c0666441da488acfd61fb6416bf46fd6597ea4), [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b), [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f)]:
  - @beverts312/backstage-plugin-hue-common@0.1.0
  - @beverts312/backstage-plugin-lights-react@0.1.0
  - @beverts312/backstage-plugin-live-reload-react@0.1.0
