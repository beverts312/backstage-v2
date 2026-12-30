# @beverts312/backstage-plugin-nest-common

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [#351](https://github.com/beverts312/backstage-v2/pull/351) [`d3d38d2`](https://github.com/beverts312/backstage-v2/commit/d3d38d272b5be6bf7b0009c5062f255db1c0df4f) Thanks [@beverts312](https://github.com/beverts312)! - Add `nest-backend`: an API to see and control Nest thermostats, with permission checks, audit events and live updates through signals. `nest-common` has its client.

- [#352](https://github.com/beverts312/backstage-v2/pull/352) [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-nest`, which adds the thermostats of a Nest account to the catalog. `nest-common` has the annotation of those entities, `isNestThermostat` and `getNestDeviceId`.

- [#354](https://github.com/beverts312/backstage-v2/pull/354) [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8) Thanks [@beverts312](https://github.com/beverts312)! - Add the Nest frontend plugin: a card with readings and controls on the entity page of Nest thermostats. Thermostats now have the `limits` that temperatures can be set to.

- [#347](https://github.com/beverts312/backstage-v2/pull/347) [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79) Thanks [@beverts312](https://github.com/beverts312)! - Add Nest libraries. `nest-node` gives backend plugins a `nestServiceRef` service
  that lists the Nest thermostats of a Google account, reads their state, and
  changes the temperature, mode and eco, through Google's official API and within
  its limits. It follows changes made elsewhere through Pub/Sub. Its `testUtils`
  export has a fake account. `nest-common` has the types, validation and
  temperature units.

- [#349](https://github.com/beverts312/backstage-v2/pull/349) [`a2d3cd5`](https://github.com/beverts312/backstage-v2/commit/a2d3cd5df93a08c61a469f212fd6dd36a33c3829) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and control Nest thermostats: `nestStateReadPermission` and `nestStateControlPermission`.
