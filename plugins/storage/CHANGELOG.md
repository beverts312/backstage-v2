# @beverts312/backstage-plugin-storage

## 0.4.1

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-react@0.4.1

## 0.4.0

### Minor Changes

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Add `FolderActionBlueprint`, for buttons of other plugins that do something with the open folder.

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-storage-react@0.4.0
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

- Updated dependencies [[`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-storage-common@0.3.0
  - @beverts312/backstage-plugin-storage-react@0.3.0

## 0.2.0

### Minor Changes

- [`6162fac`](https://github.com/beverts312/backstage-v2/commit/6162facaca6e518310c64d4621c16b6e669a48a6) Thanks [@beverts312](https://github.com/beverts312)! - Select files in the object browser for actions of other plugins that take many. They set
  `bulkLoader` in `ObjectActionBlueprint`.

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Show the buttons that other plugins add to files with `ObjectActionBlueprint` of
  `storage-react`.

### Patch Changes

- Updated dependencies [[`6162fac`](https://github.com/beverts312/backstage-v2/commit/6162facaca6e518310c64d4621c16b6e669a48a6), [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9)]:
  - @beverts312/backstage-plugin-storage-react@0.2.0
  - @beverts312/backstage-plugin-storage-common@0.2.0

## 0.1.0

### Minor Changes

- [#464](https://github.com/beverts312/backstage-v2/pull/464) [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b) Thanks [@beverts312](https://github.com/beverts312)! - Add a tab to the pages of S3 and Cloud Storage buckets to browse, download, upload and
  delete their objects.

- [#469](https://github.com/beverts312/backstage-v2/pull/469) [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2) Thanks [@beverts312](https://github.com/beverts312)! - Add a card with the size of a bucket and about what that costs a month.

### Patch Changes

- Updated dependencies [[`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b), [`72f1ad3`](https://github.com/beverts312/backstage-v2/commit/72f1ad32c725de1f620c4d38562da204ddf776a2)]:
  - @beverts312/backstage-plugin-storage-common@0.1.0
