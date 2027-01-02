# @beverts312/backstage-plugin-ubiquiti

## 0.4.2

### Patch Changes

- Updated dependencies [[`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933)]:
  - @beverts312/backstage-plugin-places-common@0.6.0
  - @beverts312/backstage-plugin-places-react@0.6.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1), [`7c8616e`](https://github.com/beverts312/backstage-v2/commit/7c8616ebfebd3f09e4997ae42721f2cc24cafd3a)]:
  - @beverts312/backstage-plugin-places-common@0.5.0
  - @beverts312/backstage-plugin-places-react@0.5.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.0

## 0.3.0

### Minor Changes

- [`957bc0e`](https://github.com/beverts312/backstage-v2/commit/957bc0ed88b7ccf9791e4d557d3ebb56f2a9d69d) Thanks [@beverts312](https://github.com/beverts312)! - Clicking something on a floor plan opens an overlay, in 2D and 3D, and a double click goes to its
  page. The overlay has the last
  snapshot and live video of Ring devices, and what sensors and UniFi devices report. Other plugins
  can add theirs with the new `ItemControlsBlueprint`.

- [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: TP-Link Kasa devices are now devices of the smart home plugin. `smart-home-backend-module-kasa`
  connects them, and replaces `kasa`, `kasa-backend` and `kasa-common`, which get no more releases.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
    backend and `smart-home-backend-module-kasa`, and remove the three old packages. `kasa.pollInterval`
    stays, but `kasa.admins` is no longer used.
  - Change the entities by hand to the kind `Device`, as
    [kasa-node](https://github.com/beverts312/backstage-v2/blob/main/plugins/kasa-node/README.md#from-the-old-kasa-plugin)
    says, and allow that kind in the folders they are in. `spec.protected` replaces the annotation
    `kasa.beverts312.io/protected`, and a `Device` that still has that is refused.
  - `smart-home.switch.control` is needed to switch them, and `smart-home.light.control` for dimmers,
    instead of `kasa.state.control`.
  - Templates and agents use `smart-home:set-state` instead of `kasa:set-state`, with `on` and `outlet` in
    `switch`, or `on` and `brightness` in `light` for dimmers.
  - The layer for floor plans is gone. The overlay of a device has its controls.
  - The import of UniFi clients takes `kasaType` instead of `isKasaDevice`, and writes a `Device`.

- [`a4a0887`](https://github.com/beverts312/backstage-v2/commit/a4a0887e09c275d90cc0e6b64ff6f3c879fb9cb7) Thanks [@beverts312](https://github.com/beverts312)! - UniFi sites have a **Devices** tab, with the live status, addresses and firmware of their routers, switches and access points.

### Patch Changes

- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`957bc0e`](https://github.com/beverts312/backstage-v2/commit/957bc0ed88b7ccf9791e4d557d3ebb56f2a9d69d), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2)]:
  - @beverts312/backstage-plugin-places-common@0.4.0
  - @beverts312/backstage-plugin-places-react@0.4.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.3.0

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-places-common@0.3.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.1

## 0.2.0

### Minor Changes

- [#475](https://github.com/beverts312/backstage-v2/pull/475) [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402) Thanks [@beverts312](https://github.com/beverts312)! - Say which clients are TP-Link Kasa devices when importing them, so that the kasa plugin has them
  without an edit of their files.

### Patch Changes

- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8), [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402)]:
  - @beverts312/backstage-plugin-places-common@0.2.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.0

## 0.1.0

### Minor Changes

- [#246](https://github.com/beverts312/backstage-v2/pull/246) [`7a3bf45`](https://github.com/beverts312/backstage-v2/commit/7a3bf4513af75897c53884d2a4c75b1ad8e37b22) Thanks [@beverts312](https://github.com/beverts312)! - Associate existing entities with a UniFi site, or remove them from it, on its Associated entities card. Clients can be linked to an existing entity in the Clients tab. Each shows the changes, and opens a pull request.

- [#242](https://github.com/beverts312/backstage-v2/pull/242) [`36b4f6b`](https://github.com/beverts312/backstage-v2/commit/36b4f6b037a3e1f252625e6b93113610c172f57d) Thanks [@beverts312](https://github.com/beverts312)! - Add a Clients tab to Ubiquiti sites. It lists the connected clients, and opens a pull request that adds the selected ones to the catalog.

- [#239](https://github.com/beverts312/backstage-v2/pull/239) [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb) Thanks [@beverts312](https://github.com/beverts312)! - Add `ubiquiti` and `ubiquiti-backend`: entity page cards for UniFi sites, with their devices, live status and associated entities, and for routers, switches and access points. The live status needs the new permission `ubiquiti.device.read`.

- [#258](https://github.com/beverts312/backstage-v2/pull/258) [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a) Thanks [@beverts312](https://github.com/beverts312)! - Import UniFi clients without a pull request, with the new permission `ubiquiti.client.import-direct`, and choose a system for each client. `catalog-repo-node` has `commitToBaseBranch` for this.

- [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3) Thanks [@beverts312](https://github.com/beverts312)! - Choose the building or room that each client is in when importing it, if the catalog has places from the places plugin.

### Patch Changes

- [#344](https://github.com/beverts312/backstage-v2/pull/344) [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3) Thanks [@beverts312](https://github.com/beverts312)! - Add outdoor places, such as a front or back yard: a `Place` with
  `spec.type: outdoor` and a building as its parent. They work as rooms do, without
  walls, and show under **Outdoors** beside the floors of the building. The UniFi
  client import can put clients in one, and names its building.

  `PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
  anything but a building for a room has to check for it.

- [#248](https://github.com/beverts312/backstage-v2/pull/248) [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to `ubiquiti`, from connecting a console to importing its clients. `FakeGithub` can be read with a glob, as in a catalog location.
- Updated dependencies [[`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9), [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf), [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3), [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413), [`df8330e`](https://github.com/beverts312/backstage-v2/commit/df8330e15e2326e6b24d8a90bf4b58fe80146fd2), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3), [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-places-common@0.1.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.1.0
