# @beverts312/backstage-plugin-ubiquiti-common

## 0.4.2

No changes in this release.

## 0.4.1

No changes in this release.

## 0.4.0

No changes in this release.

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

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- [#475](https://github.com/beverts312/backstage-v2/pull/475) [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402) Thanks [@beverts312](https://github.com/beverts312)! - Say which clients are TP-Link Kasa devices when importing them, so that the kasa plugin has them
  without an edit of their files.

## 0.1.0

### Minor Changes

- [#244](https://github.com/beverts312/backstage-v2/pull/244) [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview and open a pull request that associates existing entities with a site, or undoes that. Each can also be linked to a connected client.

- [#238](https://github.com/beverts312/backstage-v2/pull/238) [`df8330e`](https://github.com/beverts312/backstage-v2/commit/df8330e15e2326e6b24d8a90bf4b58fe80146fd2) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-ubiquiti`: entities for the sites, routers, switches and access points of the consoles in `ubiquiti.consoles`. Other entities can be associated with a site, with the `ubiquiti.beverts312.io/site` annotation or, if they can't be annotated, in a file in `ubiquiti.catalogRepo`.

- [#240](https://github.com/beverts312/backstage-v2/pull/240) [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479) Thanks [@beverts312](https://github.com/beverts312)! - Add a route to `ubiquiti-backend` that lists the clients connected to a site, and whether each is in the catalog or in an open pull request. Add `listOpenPullRequests` to `catalog-repo-node`.

- [#239](https://github.com/beverts312/backstage-v2/pull/239) [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb) Thanks [@beverts312](https://github.com/beverts312)! - Add `ubiquiti` and `ubiquiti-backend`: entity page cards for UniFi sites, with their devices, live status and associated entities, and for routers, switches and access points. The live status needs the new permission `ubiquiti.device.read`.

- [#258](https://github.com/beverts312/backstage-v2/pull/258) [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a) Thanks [@beverts312](https://github.com/beverts312)! - Import UniFi clients without a pull request, with the new permission `ubiquiti.client.import-direct`, and choose a system for each client. `catalog-repo-node` has `commitToBaseBranch` for this.

- [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3) Thanks [@beverts312](https://github.com/beverts312)! - Choose the building or room that each client is in when importing it, if the catalog has places from the places plugin.

- [#241](https://github.com/beverts312/backstage-v2/pull/241) [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview an import of connected clients, and to open a pull request on the catalog repo that adds them. The files go in the new `ubiquiti.catalogRepo.path`.

- [#215](https://github.com/beverts312/backstage-v2/pull/215) [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448) Thanks [@beverts312](https://github.com/beverts312)! - Add `ubiquiti-common` and `ubiquiti-node`, the base of a Ubiquiti UniFi plugin. `ubiquitiServiceRef` lists the sites of each console in `ubiquiti.consoles`, their routers, switches and access points, and the clients that are connected now. It only reads from the console, over its local API, and always verifies the console's certificate.

- [#221](https://github.com/beverts312/backstage-v2/pull/221) [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and import clients and to associate entities with a site, and fakes for tests and local development: `FakeUnifiConsole` in `ubiquiti-node/testUtils` and `FakeGithub` in `catalog-repo-node/testUtils`.
