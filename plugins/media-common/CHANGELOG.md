# @beverts312/backstage-plugin-media-common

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
