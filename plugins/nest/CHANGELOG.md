# @beverts312/backstage-plugin-nest

## 0.3.0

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
  - @beverts312/backstage-plugin-nest-common@0.3.0

## 0.2.0

### Minor Changes

- [`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988) Thanks [@beverts312](https://github.com/beverts312)! - Add the devices as a section to the page of the lights plugin, `/devices`, in apps that have it.

### Patch Changes

- Updated dependencies [[`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988)]:
  - @beverts312/backstage-plugin-lights-react@0.2.0
  - @beverts312/backstage-plugin-nest-common@0.2.0

## 0.1.0

### Minor Changes

- [#354](https://github.com/beverts312/backstage-v2/pull/354) [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8) Thanks [@beverts312](https://github.com/beverts312)! - Add the Nest frontend plugin: a card with readings and controls on the entity page of Nest thermostats. Thermostats now have the `limits` that temperatures can be set to.

- [#357](https://github.com/beverts312/backstage-v2/pull/357) [`4e9c779`](https://github.com/beverts312/backstage-v2/commit/4e9c779207072c5da9ab1c9344443ab9ea3cc5b8) Thanks [@beverts312](https://github.com/beverts312)! - Add a page with all Nest thermostats at `/nest`.

### Patch Changes

- [#381](https://github.com/beverts312/backstage-v2/pull/381) [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f) Thanks [@beverts312](https://github.com/beverts312)! - `useLiveReload` is now in `@beverts312/backstage-plugin-live-reload-react`, as it isn't only for lights. It is no longer in `lights-react`.

- [#360](https://github.com/beverts312/backstage-v2/pull/360) [`481808e`](https://github.com/beverts312/backstage-v2/commit/481808e76102207ce72aea1d9caa052921fe61db) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide from registering with Google to a template that sets your thermostats.

- [#379](https://github.com/beverts312/backstage-v2/pull/379) [`806b265`](https://github.com/beverts312/backstage-v2/commit/806b265c9bdffde98c04bead26acf5221e79d091) Thanks [@beverts312](https://github.com/beverts312)! - Say in the docs why Nest Temperature Sensors aren't supported.

- [#453](https://github.com/beverts312/backstage-v2/pull/453) [`0c3810f`](https://github.com/beverts312/backstage-v2/commit/0c3810fc1bd3e9a9efcb9f104b939341e16683c2) Thanks [@beverts312](https://github.com/beverts312)! - Read thermostats every 30 seconds until the first event comes in, so that a topic Google sends nothing to doesn't leave them up to an hour old. Warn at startup when `nest.events` is set without an account.

- [#461](https://github.com/beverts312/backstage-v2/pull/461) [`a8b29c8`](https://github.com/beverts312/backstage-v2/commit/a8b29c866f51c5340e117340629910f3de791ea5) Thanks [@beverts312](https://github.com/beverts312)! - Document Nest thermostats as the first vendor, and that the contract for providers is no longer marked as unstable.
- Updated dependencies [[`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b), [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f), [`d3d38d2`](https://github.com/beverts312/backstage-v2/commit/d3d38d272b5be6bf7b0009c5062f255db1c0df4f), [`39fc2a5`](https://github.com/beverts312/backstage-v2/commit/39fc2a5b25a1a907499570a8b72429f688762142), [`aab4b5c`](https://github.com/beverts312/backstage-v2/commit/aab4b5c05aef92f000789302cfd7bbf707b5fed8), [`f2f4e63`](https://github.com/beverts312/backstage-v2/commit/f2f4e63f3a76272398e59d62969f629c582afd79), [`a2d3cd5`](https://github.com/beverts312/backstage-v2/commit/a2d3cd5df93a08c61a469f212fd6dd36a33c3829)]:
  - @beverts312/backstage-plugin-lights-react@0.1.0
  - @beverts312/backstage-plugin-live-reload-react@0.1.0
  - @beverts312/backstage-plugin-nest-common@0.1.0
