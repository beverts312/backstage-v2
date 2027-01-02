# @beverts312/backstage-plugin-media

## 0.6.0

### Minor Changes

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - A media asset can have `spec.location`, with the `latitude` and `longitude` that someone set by hand. It goes before the location from the file, and stays when **Extract metadata** runs again. The card **Metadata** shows the one that applies, and `getMediaAssetLocation` gives it. Update the catalog and media backend plugins together with this, as older ones take the field for an error.

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The new tab `/media/collections` shows the collections, and lets those with `media.collection.create` create one. The card **Media** is on the pages of collections too, to see and add their assets. If you set the filter of `entity-card:media/related`, add `mediacollection` to it. `MediaApi` has the new method `createCollection`. Update the frontend and the backend together. That card now also shows and counts assets without `capturedAt`, and its dialog those without a title. They were missing.

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - Editors can set or correct the location of a media asset in the form to edit it, and go back to the one from the file. `PUT /api/media/details/<namespace>/<name>` takes `location`, and `null` to take out what was set by hand. Update the media backend together with the frontend, as an older backend refuses changes from the new form.

- [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb) Thanks [@beverts312](https://github.com/beverts312)! - Imports of many files run in the backend now, so Backstage stays usable: the dialog can be closed, and the import goes on after a reload or a restart. The new tab `/media/imports` shows how they go, and can stop them. `MediaImportDialogProps.onDone` is called when the import starts, and again at its end if the dialog is still open. `MediaApi` has new methods for imports. Update the frontend and the backend together.

- [#648](https://github.com/beverts312/backstage-v2/pull/648) [`07cbca1`](https://github.com/beverts312/backstage-v2/commit/07cbca10fbd678c08d8268bfed030c6f9864582d) Thanks [@beverts312](https://github.com/beverts312)! - The new package media-react has the cards, thumbnails and API of the media plugin, for use in other plugins. The media plugin looks and works as before, and still exports `mediaApiRef` and `MediaClient`.

### Patch Changes

- [#632](https://github.com/beverts312/backstage-v2/pull/632) [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665) Thanks [@beverts312](https://github.com/beverts312)! - The docs say people instead of contacts, like the plugin for them.

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain media collections.
- Updated dependencies [[`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb), [`07cbca1`](https://github.com/beverts312/backstage-v2/commit/07cbca10fbd678c08d8268bfed030c6f9864582d)]:
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-media-react@0.6.0
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-react@0.4.1

## 0.5.0

### Minor Changes

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - The import dialog lists workflows that run automatically, without a checkbox, and neither it nor the import of Ring recordings starts them a second time.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A storage location can say where thumbnails and proxies of its files go, with `thumbnails` and `proxies` in `spec.media` or in `media.stores`. To run a workflow again replaces its earlier result in the asset, also if that is in another store.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A bucket or file system in the catalog can turn automatic workflows on or off for its files, with `spec.media.workflows`. `spec.media.store` is optional now.

### Patch Changes

- Updated dependencies [[`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9)]:
  - @beverts312/backstage-plugin-media-common@0.5.0

## 0.4.0

### Minor Changes

- [`91409a1`](https://github.com/beverts312/backstage-v2/commit/91409a1ab7ef0584dccfdd7de23b2658623d328b) Thanks [@beverts312](https://github.com/beverts312)! - Show older workflow runs on the media page with "Show more", and fix that the page failed with `413 Payload Too Large` if there were runs for many assets. `GET /workflow-runs` now takes a `limit`, which is 50 by default.

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Scan a bucket, file system or folder for media files that no asset has yet, and import them from the results. The backend needs its database now also without Temporal.

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-media-common@0.4.0
  - @beverts312/backstage-plugin-storage-react@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.4.0

## 0.3.0

### Minor Changes

- [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c) Thanks [@beverts312](https://github.com/beverts312)! - Select several assets at `/media` and run a workflow on them. Each asset gets a run of its own.

- [`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089) Thanks [@beverts312](https://github.com/beverts312)! - The workflow **Extract metadata** can add the SHA-256 of the original, and its exposure, color,
  timecode, audio tags and credits. The page of an asset shows them, with a button to copy the checksum
  and links to other assets with the same file. The search at `/media` finds assets by checksum, artist,
  album, creator and keywords.

  Update Backstage before the media worker, as older versions refuse the new fields.

- [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c) Thanks [@beverts312](https://github.com/beverts312)! - The **Files** card of an asset links to the bucket or file system that each file is in, if that is in
  the catalog.

- [#526](https://github.com/beverts312/backstage-v2/pull/526) [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d) Thanks [@beverts312](https://github.com/beverts312)! - Other plugins can open the dialog that imports files from a bucket, with `useMediaImportDialog`, and
  give each file a title, the time it was made and what it is related to. `POST /imports` takes
  `capturedAt`.

- [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c) Thanks [@beverts312](https://github.com/beverts312)! - When you import files from a bucket, you can choose to generate a proxy and a thumbnail and to extract
  metadata right after.

- [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c) Thanks [@beverts312](https://github.com/beverts312)! - The page `/media` has tabs. **Assets** is what was there before, now at `/media/assets`, and
  links to `/media` still work. **Storage locations** has the default buckets, media stores and
  buckets with the annotation `media.beverts312.io/related: 'true'`. **Workflow runs** has the
  latest runs for the assets that you may edit.

- [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a) Thanks [@beverts312](https://github.com/beverts312)! - Relate media assets to other entities, such as places and people, with `spec.relatedTo`. Choose
  them when you edit or import an asset, or for several assets at once at `/media`. The pages of
  places and users have a card **Media** with their assets, which can also add some. The extension is
  `entity-card:media/related`.

- [`55fef7e`](https://github.com/beverts312/backstage-v2/commit/55fef7efd57418c09ae77c31ef3e5a6bd53675e0) Thanks [@beverts312](https://github.com/beverts312)! - `isRestricted` makes the dialog of `useMediaImportDialog` start with the user as the only viewer, and not
  with everyone.

- [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c) Thanks [@beverts312](https://github.com/beverts312)! - The tab **Storage locations** of `/media` shows how much the files of assets take up in each location,
  with a pie chart, and an estimated cost per month for buckets on S3 and Google Cloud Storage.

- [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a) Thanks [@beverts312](https://github.com/beverts312)! - The page of a media asset has a tab **Workflow history** with every run of a workflow on it, for
  those who may edit it. The backend now saves how each run ended, so that runs stay in the history
  after Temporal has forgotten them. The extension is `entity-content:media/workflow-history`.

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

- [`905b265`](https://github.com/beverts312/backstage-v2/commit/905b26575f9edac965cb80f7c398ad70902f0da9) Thanks [@beverts312](https://github.com/beverts312)! - **Import as media assets** when exporting Ring recordings now does all of it in the backend, also if the page
  is closed, and then starts the workflows `metadata` and `thumbnail`. The dialog of `useMediaImportDialog` has
  `workflowIds`, which are ticked at first.

### Patch Changes

- Updated dependencies [[`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089), [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-media-common@0.3.0
  - @beverts312/backstage-plugin-storage-common@0.3.0
  - @beverts312/backstage-plugin-storage-react@0.3.0

## 0.2.0

### Minor Changes

- [`6162fac`](https://github.com/beverts312/backstage-v2/commit/6162facaca6e518310c64d4621c16b6e669a48a6) Thanks [@beverts312](https://github.com/beverts312)! - Select files in the object browser and import them as media assets together.

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Import a video, audio file or image from the object browser of any bucket in the catalog as a
  media asset. Its YAML goes to a folder of its own in `media.defaults.entityBucket`, where it
  can also be edited.

- [#476](https://github.com/beverts312/backstage-v2/pull/476) [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0) Thanks [@beverts312](https://github.com/beverts312)! - Run Temporal workflows on a media asset from its page: generate a proxy, generate a thumbnail
  and extract metadata, or your own from `media.workflows`. Each can be limited to users, groups
  and assets that match a filter. Metadata shows on the page of the asset, and `/media` can be
  searched and filtered by it. The backend plugin now has a database.

### Patch Changes

- [`fef6e26`](https://github.com/beverts312/backstage-v2/commit/fef6e260abe2975291b8852f4caa9ae39ae24992) Thanks [@beverts312](https://github.com/beverts312)! - Show the files of a media asset in the right column of its page.
- Updated dependencies [[`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0), [`6162fac`](https://github.com/beverts312/backstage-v2/commit/6162facaca6e518310c64d4621c16b6e669a48a6), [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9)]:
  - @beverts312/backstage-plugin-media-common@0.2.0
  - @beverts312/backstage-plugin-storage-react@0.2.0
  - @beverts312/backstage-plugin-storage-common@0.2.0

## 0.1.0

### Minor Changes

- [#445](https://github.com/beverts312/backstage-v2/pull/445) [`b17e24e`](https://github.com/beverts312/backstage-v2/commit/b17e24ed3ec31e449190ff8e50783b0d9187b2e0) Thanks [@beverts312](https://github.com/beverts312)! - Add a page at `/media` to browse media assets as cards with thumbnails, with the filters
  of the catalog.

- [#454](https://github.com/beverts312/backstage-v2/pull/454) [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492) Thanks [@beverts312](https://github.com/beverts312)! - Edit media assets on their pages.

  - Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change is a commit to the repo with the asset's YAML. For YAML that Backstage can't write to, it says where that is.
  - `media.catalogRepo` is that repo.
  - `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
  - `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.

- [#444](https://github.com/beverts312/backstage-v2/pull/444) [`3057924`](https://github.com/beverts312/backstage-v2/commit/305792475034e395508674c1a89264ba2a8149bb) Thanks [@beverts312](https://github.com/beverts312)! - Add a frontend plugin that plays audio and video and shows images on the pages of media
  assets, with a list of their files to download.

### Patch Changes

- Updated dependencies [[`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c), [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492)]:
  - @beverts312/backstage-plugin-media-common@0.1.0
