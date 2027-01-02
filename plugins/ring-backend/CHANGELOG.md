# @beverts312/backstage-plugin-ring-backend

## 0.1.3

### Patch Changes

- Updated dependencies [[`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606), [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801), [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.5.0
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-node@0.4.1
  - @beverts312/backstage-plugin-ring-common@0.1.3
  - @beverts312/backstage-plugin-ring-node@0.1.3
  - @beverts312/backstage-plugin-smart-home-common@0.3.1

## 0.1.2

### Patch Changes

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - The import dialog lists workflows that run automatically, without a checkbox, and neither it nor the import of Ring recordings starts them a second time.
- Updated dependencies [[`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9), [`c950470`](https://github.com/beverts312/backstage-v2/commit/c9504702f795e90e6ed6e0441ef4bf79d3e879df)]:
  - @beverts312/backstage-plugin-media-common@0.5.0
  - @beverts312/backstage-plugin-smart-home-common@0.3.0
  - @beverts312/backstage-plugin-ring-common@0.1.2
  - @beverts312/backstage-plugin-ring-node@0.1.2

## 0.1.1

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527), [`a4814d8`](https://github.com/beverts312/backstage-v2/commit/a4814d883b94e9d5fcc49adc2b24836f472e8746), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-storage-node@0.4.0
  - @beverts312/backstage-plugin-media-common@0.4.0
  - @beverts312/backstage-plugin-smart-home-common@0.2.0
  - @beverts312/backstage-plugin-storage-common@0.4.0
  - @beverts312/backstage-plugin-ring-common@0.1.1
  - @beverts312/backstage-plugin-ring-node@0.1.1

## 0.1.0

### Minor Changes

- [`905b265`](https://github.com/beverts312/backstage-v2/commit/905b26575f9edac965cb80f7c398ad70902f0da9) Thanks [@beverts312](https://github.com/beverts312)! - **Import as media assets** when exporting Ring recordings now does all of it in the backend, also if the page
  is closed, and then starts the workflows `metadata` and `thumbnail`. The dialog of `useMediaImportDialog` has
  `workflowIds`, which are ticked at first.

- [`a01a90f`](https://github.com/beverts312/backstage-v2/commit/a01a90ff387fff8f00a4be3d5a3b5074ebfc6a58) Thanks [@beverts312](https://github.com/beverts312)! - Show the events of Ring doorbells and cameras, and snapshots on request: on `/ring`, and on a card and
  a tab **Events** of their entity pages.

- [`d6728e5`](https://github.com/beverts312/backstage-v2/commit/d6728e5d1deb768d3b47bb4e6c43f31aefb5c1ca) Thanks [@beverts312](https://github.com/beverts312)! - Export recordings also to file systems that Backstage mounts, such as a share of a NAS.

- [`57ae6fa`](https://github.com/beverts312/backstage-v2/commit/57ae6fa5bf10cbe5214d8e6df693aa6283564d95) Thanks [@beverts312](https://github.com/beverts312)! - Copy the recordings of chosen events to any S3 or Cloud Storage bucket in the catalog. It needs the
  permissions `ring.recording.export` and `storage.object.write`. `ring-backend` now needs `storage-node`'s
  service, with the credentials in `storage`.

- [`f7ad06a`](https://github.com/beverts312/backstage-v2/commit/f7ad06aef0983f1b14b2cb89240a8f0727b42e3e) Thanks [@beverts312](https://github.com/beverts312)! - Link a Ring account. `ring-backend` takes the code that Ring sends, keeps the tokens encrypted in its
  database, and receives Ring's webhooks. `ring` has the page that Ring opens, where an admin links the
  account, and `/ring`, where they can unlink it.

- [`e1b1b24`](https://github.com/beverts312/backstage-v2/commit/e1b1b24bee660a7096f472ccd05a9bda01caf606) Thanks [@beverts312](https://github.com/beverts312)! - Watch live video of Ring doorbells and cameras, with **Watch live** on the page of a device. It needs
  `ring.media.read`, and each time is in the audit log.

- [`55fef7e`](https://github.com/beverts312/backstage-v2/commit/55fef7efd57418c09ae77c31ef3e5a6bd53675e0) Thanks [@beverts312](https://github.com/beverts312)! - Import exported recordings as media assets, with their title, date and camera filled in. Also add
  `ring.export.folder`, the folder that is filled in at first when people export.

- [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce) Thanks [@beverts312](https://github.com/beverts312)! - **BREAKING**: Ring doorbells and cameras are now devices of the smart home plugin. `smart-home-backend-module-ring`
  connects them. The Ring plugins stay, for the account, events and exports.

  - Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its backend and
    `smart-home-backend-module-ring`. The linked account stays.
  - They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by themselves.
    Put the new ones in their rooms again.
  - `smart-home.camera.read` replaces `ring.event.read`, and `smart-home.camera.view` replaces `ring.media.read`. In the
    policy, `smartHome.admins` and `smartHome.access.camera` replace `ring.readers`, and `ring.admins` only export and
    link the account. To export also takes `smart-home.camera.read`.
  - The last snapshot and live video are in the smart home API, and `smartHome.live.stunServers` replaces
    `ring.live.stunServers`. The snapshot on a floor plan is only shown on request. The Ring API still has the snapshots
    of events, with `at`.
  - The list of devices on `/ring` is on the smart home page.
  - `RingEntityProvider` is now `createRingEntityProvider`, and `isRingDevice` and `getRingDeviceId` are for a `Device`.

### Patch Changes

- Updated dependencies [[`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089), [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890), [`905b265`](https://github.com/beverts312/backstage-v2/commit/905b26575f9edac965cb80f7c398ad70902f0da9), [`e29ed8f`](https://github.com/beverts312/backstage-v2/commit/e29ed8fb7297091a579b145c618ce7a01663a346), [`a01a90f`](https://github.com/beverts312/backstage-v2/commit/a01a90ff387fff8f00a4be3d5a3b5074ebfc6a58), [`57ae6fa`](https://github.com/beverts312/backstage-v2/commit/57ae6fa5bf10cbe5214d8e6df693aa6283564d95), [`3daeeff`](https://github.com/beverts312/backstage-v2/commit/3daeefff3ab24bdca01939ee5050d398cf8a23e0), [`f7ad06a`](https://github.com/beverts312/backstage-v2/commit/f7ad06aef0983f1b14b2cb89240a8f0727b42e3e), [`e1b1b24`](https://github.com/beverts312/backstage-v2/commit/e1b1b24bee660a7096f472ccd05a9bda01caf606), [`55fef7e`](https://github.com/beverts312/backstage-v2/commit/55fef7efd57418c09ae77c31ef3e5a6bd53675e0), [`291214c`](https://github.com/beverts312/backstage-v2/commit/291214cc69c630c0662e1c6b533c8bcf8e72d9d0), [`3ba073d`](https://github.com/beverts312/backstage-v2/commit/3ba073d76d02d85dd804d557a443205a45c7f955), [`4e86a08`](https://github.com/beverts312/backstage-v2/commit/4e86a08fd1a2954d6c2e4eab548c60e5ed4fef27), [`d3f4687`](https://github.com/beverts312/backstage-v2/commit/d3f4687a0bbd8d0958279560ac5d0817b978cb46), [`b21497d`](https://github.com/beverts312/backstage-v2/commit/b21497d1fb815d6415ba1b6be97189349fc04944), [`5b3c3d0`](https://github.com/beverts312/backstage-v2/commit/5b3c3d06fb6307f08aadb58177370ffc6d61490d), [`a606578`](https://github.com/beverts312/backstage-v2/commit/a6065780084f058f0f21f2789e96f1da28d41bce), [`50b000d`](https://github.com/beverts312/backstage-v2/commit/50b000d8cf4580a488db04c1a06bba58bf5b8dd2), [`54c4577`](https://github.com/beverts312/backstage-v2/commit/54c45770b01589a4df17c778958a5f181b0658ba)]:
  - @beverts312/backstage-plugin-media-common@0.3.0
  - @beverts312/backstage-plugin-storage-node@0.3.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.3.0
  - @beverts312/backstage-plugin-ring-common@0.1.0
  - @beverts312/backstage-plugin-ring-node@0.1.0
  - @beverts312/backstage-plugin-smart-home-common@0.1.0
