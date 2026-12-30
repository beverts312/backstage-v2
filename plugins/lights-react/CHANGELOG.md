# @beverts312/backstage-plugin-lights-react

## 0.3.0

### Minor Changes

- [#492](https://github.com/beverts312/backstage-v2/pull/492) [`3937442`](https://github.com/beverts312/backstage-v2/commit/39374428b8adf3b051bfa499f114019bc3c83e45) Thanks [@beverts312](https://github.com/beverts312)! - The devices page can group devices by room, type or brand, and filter them by name, room, brand,
  type and state.

  **Breaking:** `LightsSectionBlueprint` is replaced by `DevicesBlueprint`, which takes a hook with
  the devices instead of a component. The extensions of the plugins are now called `devices:hue`
  instead of `lights-section:hue`, and so on. Update all of these plugins together.

### Patch Changes

- Updated dependencies [[`3937442`](https://github.com/beverts312/backstage-v2/commit/39374428b8adf3b051bfa499f114019bc3c83e45)]:
  - @beverts312/backstage-plugin-live-reload-react@0.2.0
  - @beverts312/backstage-plugin-lights-common@0.3.0

## 0.2.0

### Patch Changes

- [`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988) Thanks [@beverts312](https://github.com/beverts312)! - The page is now for all smart home devices, not only lights: it is called Devices, and moved
  from `/lights` to `/devices`. To keep the old one, set `path` and `title` in the config of
  `page:lights`.
- Updated dependencies []:
  - @beverts312/backstage-plugin-lights-common@0.2.0

## 0.1.0

### Minor Changes

- [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b) Thanks [@beverts312](https://github.com/beverts312)! - Add the `lights` plugin: one page at `/lights` for the lights of all light plugins, with one filter. Plugins add a section to it with the new `LightsSectionBlueprint` of `lights-react`, as the Hue and Govee plugins now do. The page of the Hue plugin is now called Hue lights.

- [#255](https://github.com/beverts312/backstage-v2/pull/255) [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4) Thanks [@beverts312](https://github.com/beverts312)! - `useLight` has a `changeIntervalMs`, to send fewer changes to lights with a request limit. Dragging a slider no longer sends every step when the light answers fast. `LightControls` and `LightLoadError` explain a 429.

- [#243](https://github.com/beverts312/backstage-v2/pull/243) [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5) Thanks [@beverts312](https://github.com/beverts312)! - Add `lights-common` and `lights-react`, with the light state, validation and
  controls of the Hue plugin, so that other light plugins can use them. The Hue
  plugin now uses them too, and works as before.

- [#381](https://github.com/beverts312/backstage-v2/pull/381) [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f) Thanks [@beverts312](https://github.com/beverts312)! - `useLiveReload` is now in `@beverts312/backstage-plugin-live-reload-react`, as it isn't only for lights. It is no longer in `lights-react`.

### Patch Changes

- Updated dependencies [[`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f)]:
  - @beverts312/backstage-plugin-lights-common@0.1.0
  - @beverts312/backstage-plugin-live-reload-react@0.1.0
