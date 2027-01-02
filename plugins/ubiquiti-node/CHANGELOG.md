# @beverts312/backstage-plugin-ubiquiti-node

## 0.4.2

### Patch Changes

- Updated dependencies [[`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.2.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.1

## 0.4.0

### Minor Changes

- [`97703c6`](https://github.com/beverts312/backstage-v2/commit/97703c6dc7d8396b49fbdbfc7e9fc1414923b759) Thanks [@beverts312](https://github.com/beverts312)! - Add `UbiquitiConsoleConnection`, with which other packages can read any application on a UniFi console: JSON, binary answers up to a size limit, and WebSockets, all with the same check of the console's certificate. `readUbiquitiConsoleConfig` gets the settings of a console in `ubiquiti.consoles` by its name. `NODE_TLS_REJECT_UNAUTHORIZED=0` no longer turns off the check of a console's certificate.

- [`666218d`](https://github.com/beverts312/backstage-v2/commit/666218d35262c9e0b4b8d4e2f6c17666dee6e00b) Thanks [@beverts312](https://github.com/beverts312)! - Add `readUbiquitiConsoleEntry`, which reads a console from another place in config than `ubiquiti.consoles`. When a console answers with an error, `UbiquitiConsoleConnection` throws a `UbiquitiAnswerError` with its `status`.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ubiquiti-common@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [[`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944)]:
  - @beverts312/backstage-plugin-ubiquiti-common@0.3.0

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [[`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8), [`f4e4610`](https://github.com/beverts312/backstage-v2/commit/f4e461029f43aa6101e8a0ba2576c5713b14f402)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.1
  - @beverts312/backstage-plugin-ubiquiti-common@0.2.0

## 0.1.0

### Minor Changes

- [#244](https://github.com/beverts312/backstage-v2/pull/244) [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview and open a pull request that associates existing entities with a site, or undoes that. Each can also be linked to a connected client.

- [#238](https://github.com/beverts312/backstage-v2/pull/238) [`df8330e`](https://github.com/beverts312/backstage-v2/commit/df8330e15e2326e6b24d8a90bf4b58fe80146fd2) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-ubiquiti`: entities for the sites, routers, switches and access points of the consoles in `ubiquiti.consoles`. Other entities can be associated with a site, with the `ubiquiti.beverts312.io/site` annotation or, if they can't be annotated, in a file in `ubiquiti.catalogRepo`.

- [#240](https://github.com/beverts312/backstage-v2/pull/240) [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479) Thanks [@beverts312](https://github.com/beverts312)! - Add a route to `ubiquiti-backend` that lists the clients connected to a site, and whether each is in the catalog or in an open pull request. Add `listOpenPullRequests` to `catalog-repo-node`.

- [#241](https://github.com/beverts312/backstage-v2/pull/241) [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600) Thanks [@beverts312](https://github.com/beverts312)! - Add routes to `ubiquiti-backend` to preview an import of connected clients, and to open a pull request on the catalog repo that adds them. The files go in the new `ubiquiti.catalogRepo.path`.

- [#215](https://github.com/beverts312/backstage-v2/pull/215) [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448) Thanks [@beverts312](https://github.com/beverts312)! - Add `ubiquiti-common` and `ubiquiti-node`, the base of a Ubiquiti UniFi plugin. `ubiquitiServiceRef` lists the sites of each console in `ubiquiti.consoles`, their routers, switches and access points, and the clients that are connected now. It only reads from the console, over its local API, and always verifies the console's certificate.

- [#221](https://github.com/beverts312/backstage-v2/pull/221) [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101) Thanks [@beverts312](https://github.com/beverts312)! - Add the permissions to see and import clients and to associate entities with a site, and fakes for tests and local development: `FakeUnifiConsole` in `ubiquiti-node/testUtils` and `FakeGithub` in `catalog-repo-node/testUtils`.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`842ee6a`](https://github.com/beverts312/backstage-v2/commit/842ee6a8b41e01c20956b3610d2e4a6afbe23413), [`df8330e`](https://github.com/beverts312/backstage-v2/commit/df8330e15e2326e6b24d8a90bf4b58fe80146fd2), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c3ebc73`](https://github.com/beverts312/backstage-v2/commit/c3ebc7326a5c5c534f757f091f4c606fc29ea0eb), [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`39bcb0f`](https://github.com/beverts312/backstage-v2/commit/39bcb0f2b18fabdb0ff73db79463ab25ebadcbd3), [`1b2d3f6`](https://github.com/beverts312/backstage-v2/commit/1b2d3f6de8c5fe3afb21d7403891375b36e91600), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.0
  - @beverts312/backstage-plugin-ubiquiti-common@0.1.0
