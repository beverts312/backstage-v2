# @beverts312/backstage-plugin-ubiquiti-backend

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
