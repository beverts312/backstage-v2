# @beverts312/backstage-plugin-hue-node

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-hue-common@0.2.0
  - @beverts312/backstage-plugin-lights-common@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-lights-common@0.2.0
  - @beverts312/backstage-plugin-hue-common@0.1.1

## 0.1.0

### Minor Changes

- [#182](https://github.com/beverts312/backstage-v2/pull/182) [`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7) Thanks [@beverts312](https://github.com/beverts312)! - Add Philips Hue libraries. `hue-node` gives backend plugins a `hueServiceRef`
  service that lists the devices, rooms and zones of the bridges in
  `hue.bridges`, reads and changes their state, and tells about changes made
  elsewhere, over one verified and rate-limited connection to each bridge. Its
  `testUtils` export has a fake bridge. `hue-common` has the types, validation and
  color conversion.

### Patch Changes

- [#243](https://github.com/beverts312/backstage-v2/pull/243) [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5) Thanks [@beverts312](https://github.com/beverts312)! - Add `lights-common` and `lights-react`, with the light state, validation and
  controls of the Hue plugin, so that other light plugins can use them. The Hue
  plugin now uses them too, and works as before.
- Updated dependencies [[`f54c5c5`](https://github.com/beverts312/backstage-v2/commit/f54c5c506ab538f5727e7e9251c90bad54e35fb4), [`76aa4a6`](https://github.com/beverts312/backstage-v2/commit/76aa4a63eeac5e518d68324dbf5352619f8703dc), [`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7), [`d0c0666`](https://github.com/beverts312/backstage-v2/commit/d0c0666441da488acfd61fb6416bf46fd6597ea4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5)]:
  - @beverts312/backstage-plugin-hue-common@0.1.0
  - @beverts312/backstage-plugin-lights-common@0.1.0
