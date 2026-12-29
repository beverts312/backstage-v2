# @beverts312/backstage-plugin-media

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
