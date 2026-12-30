# @beverts312/backstage-plugin-kasa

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
  - @beverts312/backstage-plugin-kasa-common@0.3.0
  - @beverts312/backstage-plugin-places-react@0.3.0

## 0.2.0

### Minor Changes

- [`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988) Thanks [@beverts312](https://github.com/beverts312)! - Add the devices as a section to the page of the lights plugin, `/devices`, in apps that have it.

### Patch Changes

- Updated dependencies [[`e115159`](https://github.com/beverts312/backstage-v2/commit/e11515992292bfc85ad7dcf7790542be1cf39988)]:
  - @beverts312/backstage-plugin-lights-react@0.2.0
  - @beverts312/backstage-plugin-kasa-common@0.2.0
  - @beverts312/backstage-plugin-places-react@0.2.0

## 0.1.0

### Minor Changes

- [#465](https://github.com/beverts312/backstage-v2/pull/465) [`a0bb6e9`](https://github.com/beverts312/backstage-v2/commit/a0bb6e9295860afe6a90b8e41ffbef4f1b8035fe) Thanks [@beverts312](https://github.com/beverts312)! - Add the Kasa frontend plugin. A card on the entity page of a TP-Link Kasa device switches it, its outlets or its brightness, and shows whether it is online, its Wi-Fi signal and its firmware.

- [#466](https://github.com/beverts312/backstage-v2/pull/466) [`966afb7`](https://github.com/beverts312/backstage-v2/commit/966afb7b1d4d763d19f661184f7e3edb5190bb16) Thanks [@beverts312](https://github.com/beverts312)! - Add a page with all TP-Link Kasa devices at `/kasa`, with search, and filters for what is on, offline or has a weak Wi-Fi signal.

- [#466](https://github.com/beverts312/backstage-v2/pull/466) [`966afb7`](https://github.com/beverts312/backstage-v2/commit/966afb7b1d4d763d19f661184f7e3edb5190bb16) Thanks [@beverts312](https://github.com/beverts312)! - Add a floor plan layer that shows live which TP-Link Kasa devices are on in each room. It needs the places plugin.

### Patch Changes

- [#468](https://github.com/beverts312/backstage-v2/pull/468) [`0632c57`](https://github.com/beverts312/backstage-v2/commit/0632c57645c229dd27c1ae3ab887a6e98291d75a) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to the README, from no config to a template that switches TP-Link Kasa devices.
- Updated dependencies [[`a0bb6e9`](https://github.com/beverts312/backstage-v2/commit/a0bb6e9295860afe6a90b8e41ffbef4f1b8035fe), [`d26070e`](https://github.com/beverts312/backstage-v2/commit/d26070eb78555efed8691e272acfd72796efa490), [`b794d99`](https://github.com/beverts312/backstage-v2/commit/b794d99ba88a09d048a6362cf08ff029b8fa15be), [`ef813b7`](https://github.com/beverts312/backstage-v2/commit/ef813b7eefb7c01faa92fab8821e5367fbc7fb8b), [`2f4e895`](https://github.com/beverts312/backstage-v2/commit/2f4e895c87d83c51d846f688352bb546df44feb4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5), [`51ba103`](https://github.com/beverts312/backstage-v2/commit/51ba103388acae5d0f73728eded74edce6e7b10f), [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac), [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161), [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd)]:
  - @beverts312/backstage-plugin-kasa-common@0.1.0
  - @beverts312/backstage-plugin-lights-react@0.1.0
  - @beverts312/backstage-plugin-live-reload-react@0.1.0
  - @beverts312/backstage-plugin-places-react@0.1.0
