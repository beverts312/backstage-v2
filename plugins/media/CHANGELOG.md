# @beverts312/backstage-plugin-media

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
