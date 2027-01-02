# @beverts312/backstage-plugin-media-node

## 0.6.0

### Minor Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - `POST /api/media/collections` creates a `MediaCollection`. Its YAML goes to `collections/<name>/collection.yaml` in `media.defaults.entityBucket`, and the catalog reads it from there. It takes the new permission `media.collection.create`, so allow that in your permission policy. **Whoever can write to the bucket can now also add collections.**

### Patch Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain media collections.
- Updated dependencies [[`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606), [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801), [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.5.0
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-gcs-node@0.4.0
  - @beverts312/backstage-plugin-s3-node@0.3.1
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-node@0.4.1

## 0.5.0

### Minor Changes

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A storage location can say where thumbnails and proxies of its files go, with `thumbnails` and `proxies` in `spec.media` or in `media.stores`. To run a workflow again replaces its earlier result in the asset, also if that is in another store.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A bucket or file system in the catalog can turn automatic workflows on or off for its files, with `spec.media.workflows`. `spec.media.store` is optional now.

### Patch Changes

- Updated dependencies [[`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9)]:
  - @beverts312/backstage-plugin-media-common@0.5.0

## 0.4.0

### Minor Changes

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Folders have their `root`, to tell whether two stores are in the same place.

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-storage-node@0.4.0
  - @beverts312/backstage-plugin-media-common@0.4.0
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

- Updated dependencies [[`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089), [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-media-common@0.3.0
  - @beverts312/backstage-plugin-storage-node@0.3.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.3.0

## 0.2.0

### Minor Changes

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Add `media.defaults`, with the buckets for the YAML of imported assets, and later for
  thumbnails and proxies. Assets can use any bucket from `media.buckets.locations` by its entity
  ref, also without `spec.media`.

### Patch Changes

- [#476](https://github.com/beverts312/backstage-v2/pull/476) [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0) Thanks [@beverts312](https://github.com/beverts312)! - Say what goes to the default thumbnail and proxy buckets.
- Updated dependencies [[`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0)]:
  - @beverts312/backstage-plugin-media-common@0.2.0
  - @beverts312/backstage-plugin-storage-common@0.2.0
  - @beverts312/backstage-plugin-storage-node@0.2.0

## 0.1.0

### Minor Changes

- [#470](https://github.com/beverts312/backstage-v2/pull/470) [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925) Thanks [@beverts312](https://github.com/beverts312)! - `put` in `s3-node`, `gcs-node` and `media-node` has `ifMatch`, to only write over the version
  that you read, also for a stream. `catalog-repo-node` has `createBlobCache`.

- [#470](https://github.com/beverts312/backstage-v2/pull/470) [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925) Thanks [@beverts312](https://github.com/beverts312)! - S3 and Google Cloud Storage buckets in the catalog can be media stores, with `spec.media` on
  their entities. `media.buckets.locations` says from where such entities may come.

- [#441](https://github.com/beverts312/backstage-v2/pull/441) [`985e8e0`](https://github.com/beverts312/backstage-v2/commit/985e8e0d03f25c9a08ed84148811bf6bfedafc59) Thanks [@beverts312](https://github.com/beverts312)! - Add stores for the files of media assets: buckets in S3, Wasabi and Google Cloud
  Storage, and mounted folders. Plugins read, write and list all of them the same way
  through `mediaStoresServiceRef`, and `media.stores` in the app config lists them.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578), [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142), [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c), [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`ec6e592`](https://github.com/beverts312/backstage-v2/commit/ec6e592316b07c5a2622f4215c84b1579c87e661), [`d843f2f`](https://github.com/beverts312/backstage-v2/commit/d843f2fcd857c72f57e1948a5f72bdf8bcaddff0), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2)]:
  - @beverts312/backstage-plugin-s3-node@0.2.0
  - @beverts312/backstage-plugin-gcs-node@0.2.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0
  - @beverts312/backstage-plugin-media-common@0.1.0
  - @beverts312/backstage-plugin-storage-common@0.1.0
  - @beverts312/backstage-plugin-storage-node@0.1.0
