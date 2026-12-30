# @beverts312/backstage-plugin-govee

## 0.1.1

### Patch Changes

- Updated dependencies [[`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988)]:
  - @beverts312/backstage-plugin-lights-react@0.2.0
  - @beverts312/backstage-plugin-govee-common@0.1.1

## 0.1.0

### Minor Changes

- [#255](https://github.com/beverts312/backstage-v2/pull/255) [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4) Thanks [@beverts312](https://github.com/beverts312)! - Add the Govee frontend plugin: a card with controls on the entity page of Govee lights.

- [#256](https://github.com/beverts312/backstage-v2/pull/256) [`7944dcd`](https://github.com/beverts312/backstage-v2/commit/7944dcd8f2aabf081582ccf4ba56df5e29e79211) Thanks [@beverts312](https://github.com/beverts312)! - Add a page with all Govee lights, at `/govee`, with a filter and links to their entities.

- [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b) Thanks [@beverts312](https://github.com/beverts312)! - Add the `lights` plugin: one page at `/lights` for the lights of all light plugins, with one filter. Plugins add a section to it with the new `LightsSectionBlueprint` of `lights-react`, as the Hue and Govee plugins now do. The page of the Hue plugin is now called Hue lights.

### Patch Changes

- [#259](https://github.com/beverts312/backstage-v2/pull/259) [`5bb860d`](https://github.com/beverts312/backstage-v2/commit/5bb860db056e39ee97630f4d2e0b320e9e6b7d96) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from getting an API key to running a template that sets Govee lights.

- [#381](https://github.com/beverts312/backstage-v2/pull/381) [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f) Thanks [@beverts312](https://github.com/beverts312)! - `useLiveReload` is now in `@beverts312/backstage-plugin-live-reload-react`, as it isn't only for lights. It is no longer in `lights-react`.
- Updated dependencies [[`5509d0d`](https://github.com/beverts312/backstage-v2/commit/5509d0de5ca762fda611a4989b6adade16cfab01), [`843b786`](https://github.com/beverts312/backstage-v2/commit/843b786236cecf6069ebd0170b2d37ac2dfb3023), [`7aa3680`](https://github.com/beverts312/backstage-v2/commit/7aa3680978f9745ff6d82589b12ff0766b5a349a), [`ebef0b7`](https://github.com/beverts312/backstage-v2/commit/ebef0b7e265739a1f69fff8a09653538fada2918), [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b), [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f)]:
  - @beverts312/backstage-plugin-govee-common@0.1.0
  - @beverts312/backstage-plugin-lights-react@0.1.0
  - @beverts312/backstage-plugin-live-reload-react@0.1.0
