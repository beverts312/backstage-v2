# @beverts312/backstage-plugin-storage-node

## 0.4.1

### Patch Changes

- Updated dependencies [[`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693)]:
  - @beverts312/backstage-plugin-gcs-node@0.4.0
  - @beverts312/backstage-plugin-s3-node@0.3.1
  - @beverts312/backstage-plugin-storage-common@0.4.1

## 0.4.0

### Minor Changes

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Folders have their `root`, to tell whether two stores are in the same place.

### Patch Changes

- [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527) Thanks [@beverts312](https://github.com/beverts312)! - Workers get the folder that the source of an asset is in, so one that mounts the same folder can read it in place.
- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-storage-common@0.4.0
  - @beverts312/backstage-plugin-gcs-node@0.3.0
  - @beverts312/backstage-plugin-s3-node@0.3.0

## 0.3.0

### Minor Changes

- [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c) Thanks [@beverts312](https://github.com/beverts312)! - The tab **Storage locations** of `/media` shows how much the files of assets take up in each location,
  with a pie chart, and an estimated cost per month for buckets on S3 and Google Cloud Storage.

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

### Patch Changes

- Updated dependencies [[`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-storage-common@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-storage-common@0.2.0

## 0.1.0

### Minor Changes

- [#464](https://github.com/beverts312/backstage-v2/pull/464) [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b) Thanks [@beverts312](https://github.com/beverts312)! - Add a library that connects to the S3 and Cloud Storage buckets of any account.

- [#469](https://github.com/beverts312/backstage-v2/pull/469) [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2) Thanks [@beverts312](https://github.com/beverts312)! - Add `getUsage` for the size of a bucket, from CloudWatch or Cloud Monitoring, and about
  what that costs. `storage.prices` in the config sets prices.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`ec6e592`](https://github.com/beverts312/backstage-v2/commit/ec6e592316b07c5a2622f4215c84b1579c87e661), [`d843f2f`](https://github.com/beverts312/backstage-v2/commit/d843f2fcd857c72f57e1948a5f72bdf8bcaddff0), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2)]:
  - @beverts312/backstage-plugin-s3-node@0.2.0
  - @beverts312/backstage-plugin-gcs-node@0.2.0
  - @beverts312/backstage-plugin-storage-common@0.1.0
