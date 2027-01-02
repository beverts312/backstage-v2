# @beverts312/backstage-plugin-catalog-backend-module-media

## 0.6.0

### Minor Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - `POST /api/media/collections` creates a `MediaCollection`. Its YAML goes to `collections/<name>/collection.yaml` in `media.defaults.entityBucket`, and the catalog reads it from there. It takes the new permission `media.collection.create`, so allow that in your permission policy. **Whoever can write to the bucket can now also add collections.**

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - A new kind, `MediaCollection`, groups media assets: an asset is in a collection if its `spec.relatedTo` names it. Like an asset, a collection can have `spec.access`. **Before you allow the kind in the catalog's rules, make your permission policy cover it**, as in the README of the catalog module. Otherwise everyone sees restricted collections.

### Patch Changes

- [#633](https://github.com/beverts312/backstage-v2/pull/633) [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain media collections.
- Updated dependencies [[`3ea4168`](https://github.com/beverts312/backstage-v2/commit/3ea4168be6e3edce385b1ed4c2426610023eb665), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`8eae07e`](https://github.com/beverts312/backstage-v2/commit/8eae07e3eb91e66b519cafed18fbfefca2b8fb6c), [`139238d`](https://github.com/beverts312/backstage-v2/commit/139238d3515120ec08c16c53a1d529a2cfbb3cfb), [`9350ad0`](https://github.com/beverts312/backstage-v2/commit/9350ad0cf1f3c775f16dfa2e9d16b8decbaaffdb)]:
  - @beverts312/backstage-plugin-media-common@0.6.0
  - @beverts312/backstage-plugin-media-node@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [[`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9), [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9), [`c655505`](https://github.com/beverts312/backstage-v2/commit/c6555053b181ab478c64a69dc4c09d82daf1adf9)]:
  - @beverts312/backstage-plugin-media-common@0.5.0
  - @beverts312/backstage-plugin-media-node@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [[`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`1a671aa`](https://github.com/beverts312/backstage-v2/commit/1a671aaaae2a328099c4a4b0e1b3ea5b4d0153f4), [`52f4dc3`](https://github.com/beverts312/backstage-v2/commit/52f4dc3d5dc6139398b1219e41ce16de2ed9f527)]:
  - @beverts312/backstage-plugin-media-node@0.4.0
  - @beverts312/backstage-plugin-media-common@0.4.0

## 0.3.0

### Minor Changes

- [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a) Thanks [@beverts312](https://github.com/beverts312)! - Relate media assets to other entities, such as places and people, with `spec.relatedTo`. Choose
  them when you edit or import an asset, or for several assets at once at `/media`. The pages of
  places and users have a card **Media** with their assets, which can also add some. The extension is
  `entity-card:media/related`.

### Patch Changes

- Updated dependencies [[`18aae22`](https://github.com/beverts312/backstage-v2/commit/18aae228ea5753338024f436abfd09b79902a089), [`97272a4`](https://github.com/beverts312/backstage-v2/commit/97272a40da6aa690ac0a73e8ac19b45716757e5d), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`59c8e4a`](https://github.com/beverts312/backstage-v2/commit/59c8e4a0fffcf5b52668a8f0de4912103c8a4b7c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`41e5e01`](https://github.com/beverts312/backstage-v2/commit/41e5e0161884fe68dc7d1c55a0aa82fe0fdfc15c), [`b092b3a`](https://github.com/beverts312/backstage-v2/commit/b092b3adb0a6a7bdeb7a03e293bca26c63e2040a), [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-media-common@0.3.0
  - @beverts312/backstage-plugin-media-node@0.3.0

## 0.2.0

### Minor Changes

- [#472](https://github.com/beverts312/backstage-v2/pull/472) [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9) Thanks [@beverts312](https://github.com/beverts312)! - Provide the assets in `media.defaults.entityBucket`.

### Patch Changes

- Updated dependencies [[`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`179086c`](https://github.com/beverts312/backstage-v2/commit/179086c935647fea2489bc15e11bab3716f138e9), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0), [`6907710`](https://github.com/beverts312/backstage-v2/commit/6907710ef8f21fc3d0bb95892f104cce652a99c0)]:
  - @beverts312/backstage-plugin-media-node@0.2.0
  - @beverts312/backstage-plugin-media-common@0.2.0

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
