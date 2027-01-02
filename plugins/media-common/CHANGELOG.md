# @beverts312/backstage-plugin-media-common

## 0.6.0

### Minor Changes

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - A media asset can have `spec.location`, with the `latitude` and `longitude` that someone set by hand. It goes before the location from the file, and stays when **Extract metadata** runs again. The card **Metadata** shows the one that applies, and `getMediaAssetLocation` gives it. Update the catalog and media backend plugins together with this, as older ones take the field for an error.

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - `POST /api/media/collections` creates a `MediaCollection`. Its YAML goes to `collections/<name>/collection.yaml` in `media.defaults.entityBucket`, and the catalog reads it from there. It takes the new permission `media.collection.create`, so allow that in your permission policy. **Whoever can write to the bucket can now also add collections.**

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - A new kind, `MediaCollection`, groups media assets: an asset is in a collection if its `spec.relatedTo` names it. Like an asset, a collection can have `spec.access`. **Before you allow the kind in the catalog's rules, make your permission policy cover it**, as in the README of the catalog module. Otherwise everyone sees restricted collections.

- [#645](https://github.com/beverts312/backstage-v2/pull/645) [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb) Thanks [@beverts312](https://github.com/beverts312)! - Editors can set or correct the location of a media asset in the form to edit it, and go back to the one from the file. `PUT /api/media/details/<namespace>/<name>` takes `location`, and `null` to take out what was set by hand. Update the media backend together with the frontend, as an older backend refuses changes from the new form.

- [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb) Thanks [@beverts312](https://github.com/beverts312)! - Imports of many files run in the backend now, so Backstage stays usable: the dialog can be closed, and the import goes on after a reload or a restart. The new tab `/media/imports` shows how they go, and can stop them. `MediaImportDialogProps.onDone` is called when the import starts, and again at its end if the dialog is still open. `MediaApi` has new methods for imports. Update the frontend and the backend together.

### Patch Changes

- [#632](https://github.com/beverts312/backstage-v2/pull/632) [`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665) Thanks [@beverts312](https://github.com/beverts312)! - The docs say people instead of contacts, like the plugin for them.

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain media collections.

## 0.5.0

### Minor Changes

- [#626](https://github.com/beverts312/backstage-v2/pull/626) [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9) Thanks [@beverts312](https://github.com/beverts312)! - The import dialog lists workflows that run automatically, without a checkbox, and neither it nor the import of Ring recordings starts them a second time.

## 0.4.0

### Minor Changes

- [#612](https://github.com/beverts312/backstage-v2/pull/612) [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4) Thanks [@beverts312](https://github.com/beverts312)! - Scan a bucket, file system or folder for media files that no asset has yet, and import them from the results. The backend needs its database now also without Temporal.

- [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527) Thanks [@beverts312](https://github.com/beverts312)! - Workers get the folder that the source of an asset is in, so one that mounts the same folder can read it in place.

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

- [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a) Thanks [@beverts312](https://github.com/beverts312)! - The page of a media asset has a tab **Workflow history** with every run of a workflow on it, for
  those who may edit it. The backend now saves how each run ended, so that runs stay in the history
  after Temporal has forgotten them. The extension is `entity-content:media/workflow-history`.

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

## 0.2.0

### Minor Changes

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Add the permission `media.asset.import` and `getMediaFormat`. The `store` of a file can be the
  entity ref of a bucket, such as `resource:default/raw-footage`.

- [#476](https://github.com/beverts312/backstage-v2/pull/476) [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0) Thanks [@beverts312](https://github.com/beverts312)! - Add `spec.metadata` to media assets, for the camera, location, frame rate and so on, and the
  types for workflows. Older versions refuse assets that have it.

## 0.1.0

### Minor Changes

- [#439](https://github.com/beverts312/backstage-v2/pull/439) [`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c) Thanks [@beverts312](https://github.com/beverts312)! - Add access per media asset. The catalog module has a permission rule for who may view,
  edit and manage an asset, for use in a permission policy, and `media-common` has the
  permissions to edit an asset and to change its access.

- [#438](https://github.com/beverts312/backstage-v2/pull/438) [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd) Thanks [@beverts312](https://github.com/beverts312)! - Add the `MediaAsset` kind for audio, video and images. An asset lists its files, such
  as an original, a proxy and a thumbnail, and can name who may read, edit and manage it.
  The catalog module checks assets and relates them to their owner and system.

- [#454](https://github.com/beverts312/backstage-v2/pull/454) [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492) Thanks [@beverts312](https://github.com/beverts312)! - Edit media assets on their pages.

  - Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change is a commit to the repo with the asset's YAML. For YAML that Backstage can't write to, it says where that is.
  - `media.catalogRepo` is that repo.
  - `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
  - `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.
