# @beverts312/backstage-plugin-ubiquiti-backend

## 0.4.2

### Patch Changes

- Updated dependencies [[`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea), [`d3a83b0`](https://github.com/beverts312/backstage-v2/commit/d3a83b035f334bcab4c597416e17a5c5d01ef933)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.2.0
  - @beverts312/backstage-plugin-places-common@0.6.0
  - @beverts312/backstage-plugin-ubiquiti-node@0.4.2
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.2
  - @beverts312/backstage-plugin-smart-home-common@0.3.1

## 0.4.1

### Patch Changes

- Updated dependencies [[`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.1
  - @beverts312/backstage-plugin-ubiquiti-node@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies [[`5d03940`](https://github.com/beverts312/backstage-v2/commit/5d039405af026adedb863eaf145e8560d40495a1), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`97703c6`](https://github.com/beverts312/backstage-v2/commit/97703c6dc7d8396b49fbdbfc7e9fc1414923b759), [`666218d`](https://github.com/beverts312/backstage-v2/commit/666218d35262c9e0b4b8d4e2f6c17666dee6e00b)]:
  - @beverts312/backstage-plugin-places-common@0.5.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
  - @beverts312/backstage-plugin-ubiquiti-node@0.4.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.0

## 0.3.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`4774b53`](https://github.com/beverts312/backstage-v2/commit/4774b53b414d57a6c4b771b81addeb77ecb24d74), [`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-places-common@0.4.0
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.3.0
  - @beverts312/backstage-plugin-ubiquiti-node@0.3.0

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-kasa-common@0.3.0
  - @beverts312/backstage-plugin-places-common@0.3.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.1
  - @beverts312/backstage-plugin-ubiquiti-node@0.2.1

## 0.2.0

### Minor Changes

- [#475](https://github.com/beverts312/backstage-v2/pull/475) [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402) Thanks [@beverts312](https://github.com/beverts312)! - Say which clients are TP-Link Kasa devices when importing them, so that the kasa plugin has them
  without an edit of their files.

### Patch Changes

- Updated dependencies [[`b9c2c05`](https://github.com/beverts312/backstage-v2/commit/b9c2c05280d010e846c2a5435637ecc5c37dd66d), [`6faf56e`](https://github.com/beverts312/backstage-v2/commit/6faf56e94840760c87c19c70c60c4fe98ff50d2c), [`cd5ac21`](https://github.com/beverts312/backstage-v2/commit/cd5ac216635bccbaad66bef2a66aa0b0a327a1dc), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8), [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402)]:
  - @beverts312/backstage-plugin-places-common@0.2.0
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.1
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.0
  - @beverts312/backstage-plugin-ubiquiti-node@0.2.0
  - @beverts312/backstage-plugin-kasa-common@0.2.0

## 0.1.0

### Minor Changes

- [#244](https://github.com/beverts312/backstage-v2/pull/244) [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview and open a pull request that associates existing entities with a site, or undoes that. Each can also be linked to a connected client.

- [#240](https://github.com/beverts312/backstage-v2/pull/240) [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479) Thanks [@beverts312](https://github.com/beverts312)! - Add a route to `ubiquiti-backend` that lists the clients connected to a site, and whether each is in the catalog or in an open pull request. Add `listOpenPullRequests` to `catalog-repo-node`.

- [#239](https://github.com/beverts312/backstage-v2/pull/239) [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb) Thanks [@beverts312](https://github.com/beverts312)! - Add `ubiquiti` and `ubiquiti-backend`: entity page cards for UniFi sites, with their devices, live status and associated entities, and for routers, switches and access points. The live status needs the new permission `ubiquiti.device.read`.

- [#258](https://github.com/beverts312/backstage-v2/pull/258) [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a) Thanks [@beverts312](https://github.com/beverts312)! - Import UniFi clients without a pull request, with the new permission `ubiquiti.client.import-direct`, and choose a system for each client. `catalog-repo-node` has `commitToBaseBranch` for this.

- [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3) Thanks [@beverts312](https://github.com/beverts312)! - Choose the building or room that each client is in when importing it, if the catalog has places from the places plugin.

- [#241](https://github.com/beverts312/backstage-v2/pull/241) [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview an import of connected clients, and to open a pull request on the catalog repo that adds them. The files go in the new `ubiquiti.catalogRepo.path`.

### Patch Changes

- [#248](https://github.com/beverts312/backstage-v2/pull/248) [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889) Thanks [@beverts312](https://github.com/beverts312)! - Add a guide to `ubiquiti`, from connecting a console to importing its clients. `FakeGithub` can be read with a glob, as in a catalog location.
- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`80cf4a3`](https://github.com/beverts312/backstage-v2/commit/80cf4a36e278dedc9415c2d8aa6016cf1460fce9), [`8261e4c`](https://github.com/beverts312/backstage-v2/commit/8261e4cb99a3f17342692fb4c6bca7bab4aaaacf), [`6d3682c`](https://github.com/beverts312/backstage-v2/commit/6d3682ce08b079b6e24d16aefc41fdc8f7d992a3), [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413), [`df8330e`](https://github.com/beverts312/backstage-v2/commit/df8330e15e2326e6b24d8a90bf4b58fe80146fd2), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb), [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3), [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.0
  - @beverts312/backstage-plugin-places-common@0.1.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.1.0
  - @beverts312/backstage-plugin-ubiquiti-node@0.1.0
