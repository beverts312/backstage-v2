# @beverts312/backstage-plugin-catalog-backend-module-govee

## 0.3.2

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-govee-node@0.3.2
  - @beverts312/backstage-plugin-smart-home-node@0.3.0

## 0.3.1

### Patch Changes

- Updated dependencies [[`b1ff8fb`](https://github.com/beverts312/backstage-v2/commit/b1ff8fb3fa1bbeffbd551729b18fda54587e8b44), [`6c3f0db`](https://github.com/beverts312/backstage-v2/commit/6c3f0db613d361774e81db43d214663c6d5c8161), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`c02644a`](https://github.com/beverts312/backstage-v2/commit/c02644af401e7ad3bc370e717142f13680305adc)]:
  - @beverts312/backstage-plugin-smart-home-node@0.2.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
  - @beverts312/backstage-plugin-govee-node@0.3.1

## 0.3.0

### Minor Changes

- [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Govee lights are now devices of the smart home plugin. `smart-home-backend-module-govee`
  connects them, and replaces `govee`, `govee-backend` and `govee-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-govee`, and remove the three old packages. The settings in
    `govee` stay the same.
  - Lights are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go
    away by themselves. Put the new ones in their rooms again.
  - `smart-home.light.control` is needed to control them, instead of `govee.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `govee:set-state`.
  - `GoveeEntityProvider` is now `createGoveeEntityProvider`.

  The page of a device shows its ID, and its Bluetooth MAC address if that is known. A `DeviceProvider` can
  say why a single device has no state, and `readDeviceCatalogConfig` takes a default frequency.

### Patch Changes

- [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2) Thanks [@beverts312](https://github.com/beverts312)! - Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
  one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
  `PUT /placements` of the places backend.

  - Every `Device` that is in no place can be put in one on its page, whatever its type.
  - `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
    `places` still exports the first two.
  - **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
    the frontend.

- Updated dependencies [[`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`a2aa012`](https://github.com/beverts312/backstage-v2/commit/a2aa012de04e0b6586a467be05e2e08052f613e5), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`1e3f1c1`](https://github.com/beverts312/backstage-v2/commit/1e3f1c1687b6fc7794892175e5265150711c7fe5), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
  - @beverts312/backstage-plugin-smart-home-node@0.1.0
  - @beverts312/backstage-plugin-govee-node@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-govee-common@0.2.0
  - @beverts312/backstage-plugin-govee-node@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-govee-common@0.1.1
  - @beverts312/backstage-plugin-govee-node@0.1.1

## 0.1.0

### Minor Changes

- [#251](https://github.com/beverts312/backstage-v2/pull/251) [`843b786`](https://github.com/beverts312/backstage-v2/commit/843b786236cecf6069ebd0170b2d37ac2dfb3023) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-govee`, which adds the lights of a Govee account to the catalog. `govee-common` has the annotations of those entities, `isGoveeLight` and `getGoveeDeviceId`.

### Patch Changes

- Updated dependencies [[`5509d0d`](https://github.com/beverts312/backstage-v2/commit/5509d0de5ca762fda611a4989b6adade16cfab01), [`843b786`](https://github.com/beverts312/backstage-v2/commit/843b786236cecf6069ebd0170b2d37ac2dfb3023), [`9ce5387`](https://github.com/beverts312/backstage-v2/commit/9ce5387a729d02cdd4e4d86f87931418b36d3c8e), [`5bb860d`](https://github.com/beverts312/backstage-v2/commit/5bb860db056e39ee97630f4d2e0b320e9e6b7d96), [`7aa3680`](https://github.com/beverts312/backstage-v2/commit/7aa3680978f9745ff6d82589b12ff0766b5a349a), [`ebef0b7`](https://github.com/beverts312/backstage-v2/commit/ebef0b7e265739a1f69fff8a09653538fada2918)]:
  - @beverts312/backstage-plugin-govee-common@0.1.0
  - @beverts312/backstage-plugin-govee-node@0.1.0
