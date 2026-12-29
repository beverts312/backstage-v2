# @beverts312/backstage-plugin-catalog-backend-module-media

## 0.1.0

### Minor Changes

- [#439](https://github.com/beverts312/backstage-v2/pull/439) [`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c) Thanks [@beverts312](https://github.com/beverts312)! - Add access per media asset. The catalog module has a permission rule for who may view,
  edit and manage an asset, for use in a permission policy, and `media-common` has the
  permissions to edit an asset and to change its access.

- [#438](https://github.com/beverts312/backstage-v2/pull/438) [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd) Thanks [@beverts312](https://github.com/beverts312)! - Add the `MediaAsset` kind for audio, video and images. An asset lists its files, such
  as an original, a proxy and a thumbnail, and can name who may read, edit and manage it.
  The catalog module checks assets and relates them to their owner and system.

### Patch Changes

- Updated dependencies [[`9ecfcfa`](https://github.com/beverts312/backstage-v2/commit/9ecfcfa369d29908f25235f0369d0733f23b574c), [`280fb9a`](https://github.com/beverts312/backstage-v2/commit/280fb9a120a09e545566a3d9b71067c899fed9fd), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492)]:
  - @beverts312/backstage-plugin-media-common@0.1.0
