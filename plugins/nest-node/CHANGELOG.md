# @beverts312/backstage-plugin-nest-node

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-nest-common@0.2.0

## 0.1.0

### Minor Changes

- [#354](https://github.com/beverts312/backstage-v2/pull/354) [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8) Thanks [@beverts312](https://github.com/beverts312)! - Add the Nest frontend plugin: a card with readings and controls on the entity page of Nest thermostats. Thermostats now have the `limits` that temperatures can be set to.

- [#461](https://github.com/beverts312/backstage-v2/pull/461) [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5) Thanks [@beverts312](https://github.com/beverts312)! - Add `getKnownStates` to the service, which gives what is known of all thermostats and when that was last right, without asking Google because it is old.

- [#347](https://github.com/beverts312/backstage-v2/pull/347) [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79) Thanks [@beverts312](https://github.com/beverts312)! - Add Nest libraries. `nest-node` gives backend plugins a `nestServiceRef` service
  that lists the Nest thermostats of a Google account, reads their state, and
  changes the temperature, mode and eco, through Google's official API and within
  its limits. It follows changes made elsewhere through Pub/Sub. Its `testUtils`
  export has a fake account. `nest-common` has the types, validation and
  temperature units.

### Patch Changes

- [#360](https://github.com/beverts312/backstage-v2/pull/360) [`481808e`](https://github.com/beverts312/backstage-v2/commit/481808e76102207ce72aea1d9caa052921fe61db) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from registering with Google to a template that sets your thermostats.

- [#379](https://github.com/beverts312/backstage-v2/pull/379) [`806b265`](https://github.com/beverts312/backstage-v2/commit/806b265c9bdffde98c04bead26acf5221e79d091) Thanks [@beverts312](https://github.com/beverts312)! - Say in the docs why Nest Temperature Sensors aren't supported.

- [#453](https://github.com/beverts312/backstage-v2/pull/453) [`0c3810f`](https://github.com/beverts312/backstage-v2/commit/0c3810fc1bd3e9a9efcb9f104b939341e16683c2) Thanks [@beverts312](https://github.com/beverts312)! - Read thermostats every 30 seconds until the first event comes in, so that a topic Google sends nothing to doesn't leave them up to an hour old. Warn at startup when `nest.events` is set without an account.
- Updated dependencies [[`d3d38d2`](https://github.com/beverts312/backstage-v2/commit/d3d38d272b5be6bf7b0009c5062f255db1c0df4f), [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142), [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8), [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79), [`a2d3cd5`](https://github.com/beverts312/backstage-v2/commit/a2d3cd5df93a08c61a469f212fd6dd36a33c3829)]:
  - @beverts312/backstage-plugin-nest-common@0.1.0
