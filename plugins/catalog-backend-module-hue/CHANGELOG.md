# @beverts312/backstage-plugin-catalog-backend-module-hue

## 0.3.2

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-hue-node@0.3.2
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
  - @beverts312/backstage-plugin-hue-node@0.3.1

## 0.3.0

### Minor Changes

- [`6033559`](https://github.com/beverts312/backstage-v2/commit/603355979e00b062e5e95cd611cbd7620c0c9927) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Philips Hue lights, plugs, rooms and zones are now devices of the smart home plugin.
  `smart-home-backend-module-hue` connects them, and replaces `hue`, `hue-backend` and `hue-common`, which get
  no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-hue`, and remove the three old packages. The settings in
    `hue.bridges` and `hue.catalog` stay the same.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
    themselves. Put the new ones in their rooms again: Hue's own rooms are suggested.
  - `smart-home.light.control` is needed to control lights, rooms and zones, and `smart-home.switch.control` for
    smart plugs, instead of `hue.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `hue:set-state`.
  - `HueEntityProvider` is now `createHueEntityProvider`, and `hue-node` has the types that were in
    `hue-common`. In it, a smart plug has the type `plug` instead of `light`.

  While some devices of a vendor can't be reached, one that is missing no longer shows as unknown.

### Patch Changes

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`6033559`](https://github.com/beverts312/backstage-v2/commit/603355979e00b062e5e95cd611cbd7620c0c9927), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
  - @beverts312/backstage-plugin-hue-node@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-hue-common@0.2.0
  - @beverts312/backstage-plugin-hue-node@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-hue-common@0.1.1
  - @beverts312/backstage-plugin-hue-node@0.1.1

## 0.1.0

### Minor Changes

- [#187](https://github.com/beverts312/backstage-v2/pull/187) [`49e0973`](https://github.com/beverts312/backstage-v2/commit/49e0973396ea7dc605b6de733ab328422ea8326b) Thanks [@beverts312](https://github.com/beverts312)! - Add a catalog module that provides entities for the devices, rooms and zones on
  Philips Hue bridges.

### Patch Changes

- Updated dependencies [[`f54c5c5`](https://github.com/beverts312/backstage-v2/commit/f54c5c506ab538f5727e7e9251c90bad54e35fb4), [`76aa4a6`](https://github.com/beverts312/backstage-v2/commit/76aa4a63eeac5e518d68324dbf5352619f8703dc), [`4216de9`](https://github.com/beverts312/backstage-v2/commit/4216de922a003a9dfda5c6115ce9d1588e430fd7), [`d0c0666`](https://github.com/beverts312/backstage-v2/commit/d0c0666441da488acfd61fb6416bf46fd6597ea4), [`1391b5d`](https://github.com/beverts312/backstage-v2/commit/1391b5d2c459033ccb5aa1a4d1a3ee734b114cb5)]:
  - @beverts312/backstage-plugin-hue-common@0.1.0
  - @beverts312/backstage-plugin-hue-node@0.1.0
