# @beverts312/backstage-plugin-storage-backend

## 0.4.1

### Patch Changes

- Updated dependencies [[`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606), [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.5.0
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-node@0.4.1

## 0.4.0

### Minor Changes

- [#592](https://github.com/beverts312/backstage-v2/pull/592) [`51b057e`](https://github.com/beverts312/backstage-v2/commit/51b057e655aef18e207b5cc20fe5476092b10615) Thanks [@beverts312](https://github.com/beverts312)! - Serve an OpenAPI spec at `/openapi.json`, so the API can be added to the catalog.

### Patch Changes

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Add `isHidden` and `hasHiddenPart`, which tell the files that a NAS or Mac keeps for itself.
- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-storage-node@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.4.0

## 0.3.0

### Minor Changes

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

### Patch Changes

- Updated dependencies [[`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-storage-node@0.3.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-storage-common@0.2.0
  - @beverts312/backstage-plugin-storage-node@0.2.0

## 0.1.0

### Minor Changes

- [#464](https://github.com/beverts312/backstage-v2/pull/464) [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b) Thanks [@beverts312](https://github.com/beverts312)! - Add a backend plugin to list, download, upload and delete the objects of the buckets in
  the catalog, for those with permission.

- [#469](https://github.com/beverts312/backstage-v2/pull/469) [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2) Thanks [@beverts312](https://github.com/beverts312)! - Add a route for the size of a bucket and about what that costs, with the permission
  `storage.usage.read`.

### Patch Changes

- Updated dependencies [[`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578), [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142), [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0
  - @beverts312/backstage-plugin-storage-common@0.1.0
  - @beverts312/backstage-plugin-storage-node@0.1.0
