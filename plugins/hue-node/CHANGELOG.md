# @beverts312/backstage-plugin-hue-node

## 0.1.0

### Minor Changes

- [#182](https://github.com/beverts312/backstage-v2/pull/182) [`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7) Thanks [@beverts312](https://github.com/beverts312)! - Add Philips Hue libraries. `hue-node` gives backend plugins a `hueServiceRef`
  service that lists the devices, rooms and zones of the bridges in
  `hue.bridges`, reads and changes their state, and tells about changes made
  elsewhere, over one verified and rate-limited connection to each bridge. Its
  `testUtils` export has a fake bridge. `hue-common` has the types, validation and
  color conversion.

### Patch Changes

- Updated dependencies [[`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7)]:
  - @beverts312/backstage-plugin-hue-common@0.1.0
