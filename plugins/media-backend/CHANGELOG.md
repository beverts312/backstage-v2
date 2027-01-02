# @beverts312/backstage-plugin-media-backend

## 0.6.0

### Minor Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - `POST /api/media/collections` creates a `MediaCollection`. Its YAML goes to `collections/<name>/collection.yaml` in `media.defaults.entityBucket`, and the catalog reads it from there. It takes the new permission `media.collection.create`, so allow that in your permission policy. **Whoever can write to the bucket can now also add collections.**

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - Editors can set or correct the location of a media asset in the form to edit it, and go back to the one from the file. `PUT /api/media/details/<namespace>/<name>` takes `location`, and `null` to take out what was set by hand. Update the media backend together with the frontend, as an older backend refuses changes from the new form.

- [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb) Thanks [@beverts312](https://github.com/beverts312)! - Imports of many files run in the backend now, so Backstage stays usable: the dialog can be closed, and the import goes on after a reload or a restart. The new tab `/media/imports` shows how they go, and can stop them. `MediaImportDialogProps.onDone` is called when the import starts, and again at its end if the dialog is still open. `MediaApi` has new methods for imports. Update the frontend and the backend together.

### Patch Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain media collections.
- Updated dependencies [[`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea), [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.2.0
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-media-node@0.6.0
  - @beverts312/backstage-plugin-storage-common@0.4.1
  - @beverts312/backstage-plugin-storage-node@0.4.1

## 0.5.0

### Minor Changes

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - The import dialog lists workflows that run automatically, without a checkbox, and neither it nor the import of Ring recordings starts them a second time.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - Workflows with `automatic: true` in `media.workflows` run on imported assets by themselves, also if the browser is closed or Backstage restarts.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A storage location can say where thumbnails and proxies of its files go, with `thumbnails` and `proxies` in `spec.media` or in `media.stores`. To run a workflow again replaces its earlier result in the asset, also if that is in another store.

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - A bucket or file system in the catalog can turn automatic workflows on or off for its files, with `spec.media.workflows`. `spec.media.store` is optional now.

### Patch Changes

- Updated dependencies [[`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9), [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9), [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9)]:
  - @beverts312/backstage-plugin-media-common@0.5.0
  - @beverts312/backstage-plugin-media-node@0.5.0

## 0.4.0

### Minor Changes

- [`91409a1`](https://github.com/beverts312/backstage-v2/commit/91409a1ab7ef0584dccfdd7de23b2658623d328b) Thanks [@beverts312](https://github.com/beverts312)! - Show older workflow runs on the media page with "Show more", and fix that the page failed with `413 Payload Too Large` if there were runs for many assets. `GET /workflow-runs` now takes a `limit`, which is 50 by default.

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Scan a bucket, file system or folder for media files that no asset has yet, and import them from the results. The backend needs its database now also without Temporal.

- [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527) Thanks [@beverts312](https://github.com/beverts312)! - Workers get the folder that the source of an asset is in, so one that mounts the same folder can read it in place.

- [#592](https://github.com/beverts312/backstage-v2/pull/592) [`51b057e`](https://github.com/beverts312/backstage-v2/commit/51b057e655aef18e207b5cc20fe5476092b10615) Thanks [@beverts312](https://github.com/beverts312)! - Serve an OpenAPI spec at `/openapi.json`, so the API can be added to the catalog.

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4)]:
  - @beverts312/backstage-plugin-media-node@0.4.0
  - @beverts312/backstage-plugin-storage-node@0.4.0
  - @beverts312/backstage-plugin-media-common@0.4.0
  - @beverts312/backstage-plugin-storage-common@0.4.0

## 0.3.0

### Minor Changes

- [`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089) Thanks [@beverts312](https://github.com/beverts312)! - The workflow **Extract metadata** can add the SHA-256 of the original, and its exposure, color,
  timecode, audio tags and credits. The page of an asset shows them, with a button to copy the checksum
  and links to other assets with the same file. The search at `/media` finds assets by checksum, artist,
  album, creator and keywords.

  Update Backstage before the media worker, as older versions refuse the new fields.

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

- [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c) Thanks [@beverts312](https://github.com/beverts312)! - The tab **Storage locations** of `/media` shows how much the files of assets take up in each location,
  with a pie chart, and an estimated cost per month for buckets on S3 and Google Cloud Storage.

- [`22c3346`](https://github.com/beverts312/backstage-v2/commit/22c3346d6a18e5827c20f843453653fcc82a18a4) Thanks [@beverts312](https://github.com/beverts312)! - Actions for software templates and AI agents to run workflows on assets: `run-asset-workflow`
  starts one on up to 50 assets, and `list-asset-workflows` says how the last runs went. To use
  them, add `media` to `backend.actions.pluginSources`.

- [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a) Thanks [@beverts312](https://github.com/beverts312)! - The page of a media asset has a tab **Workflow history** with every run of a workflow on it, for
  those who may edit it. The backend now saves how each run ended, so that runs stay in the history
  after Temporal has forgotten them. The extension is `entity-content:media/workflow-history`.

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

### Patch Changes

- [`7f1e93b`](https://github.com/beverts312/backstage-v2/commit/7f1e93b855d538f847933bb91b67a3cefde901a3) Thanks [@beverts312](https://github.com/beverts312)! - If the name of an imported asset is taken, the new one gets a random suffix, such as
  `beach-at-dawn-3f9a1c07` instead of `beach-at-dawn-2`.
- Updated dependencies [[`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089), [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-media-common@0.3.0
  - @beverts312/backstage-plugin-media-node@0.3.0
  - @beverts312/backstage-plugin-storage-node@0.3.0
  - @beverts312/backstage-plugin-storage-common@0.3.0
  - @beverts312/backstage-plugin-temporal-common@0.2.0
  - @beverts312/backstage-plugin-temporal-node@0.2.0

## 0.2.0

### Minor Changes

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Import a video, audio file or image from the object browser of any bucket in the catalog as a
  media asset. Its YAML goes to a folder of its own in `media.defaults.entityBucket`, where it
  can also be edited.

- [#476](https://github.com/beverts312/backstage-v2/pull/476) [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0) Thanks [@beverts312](https://github.com/beverts312)! - Run Temporal workflows on a media asset from its page: generate a proxy, generate a thumbnail
  and extract metadata, or your own from `media.workflows`. Each can be limited to users, groups
  and assets that match a filter. Metadata shows on the page of the asset, and `/media` can be
  searched and filtered by it. The backend plugin now has a database.

### Patch Changes

- Updated dependencies [[`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0), [`c0f0a77`](https://github.com/beverts312/backstage-v2/commit/c0f0a77fcea0ec5bf27182e842d08e392765ead8)]:
  - @beverts312/backstage-plugin-media-node@0.2.0
  - @beverts312/backstage-plugin-media-common@0.2.0
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.1
  - @beverts312/backstage-plugin-storage-common@0.2.0

## 0.1.0

### Minor Changes

- [#443](https://github.com/beverts312/backstage-v2/pull/443) [`2e5fb5d`](https://github.com/beverts312/backstage-v2/commit/2e5fb5d1844db6dd6c727df1e21d6312d2acace2) Thanks [@beverts312](https://github.com/beverts312)! - Add a backend plugin that serves the files of media assets to those who may see them.
  Files in buckets are a redirect to a link that works for a short time, and files in
  mounted folders are streamed.

- [#454](https://github.com/beverts312/backstage-v2/pull/454) [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492) Thanks [@beverts312](https://github.com/beverts312)! - Edit media assets on their pages.

  - Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change is a commit to the repo with the asset's YAML. For YAML that Backstage can't write to, it says where that is.
  - `media.catalogRepo` is that repo.
  - `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
  - `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c), [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd), [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`985e8e0`](https://github.com/beverts312/backstage-v2/commit/985e8e0d03f25c9a08ed84148811bf6bfedafc59), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-media-node@0.1.0
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.0
  - @beverts312/backstage-plugin-media-common@0.1.0
