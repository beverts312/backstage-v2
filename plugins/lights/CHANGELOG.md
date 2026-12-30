# @beverts312/backstage-plugin-lights

## 0.2.0

### Minor Changes

- [`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988) Thanks [@beverts312](https://github.com/beverts312)! - The page is now for all smart home devices, not only lights: it is called Devices, and moved
  from `/lights` to `/devices`. To keep the old one, set `path` and `title` in the config of
  `page:lights`.

### Patch Changes

- Updated dependencies [[`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988)]:
  - @beverts312/backstage-plugin-lights-react@0.2.0

## 0.1.0

### Minor Changes

- [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b) Thanks [@beverts312](https://github.com/beverts312)! - Add the `lights` plugin: one page at `/lights` for the lights of all light plugins, with one filter. Plugins add a section to it with the new `LightsSectionBlueprint` of `lights-react`, as the Hue and Govee plugins now do. The page of the Hue plugin is now called Hue lights.

### Patch Changes

- Updated dependencies [[`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b), [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f)]:
  - @beverts312/backstage-plugin-lights-react@0.1.0
