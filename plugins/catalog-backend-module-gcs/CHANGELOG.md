# @beverts312/backstage-plugin-catalog-backend-module-gcs

## 0.4.0

### Minor Changes

- [`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa) Thanks [@beverts312](https://github.com/beverts312)! - Files that a plugin changed are read right away, if it publishes an event with `GCS_OBJECTS_CHANGED_TOPIC`. If plugins deleted the last files that way, their entities are removed.

### Patch Changes

- Updated dependencies [[`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693)]:
  - @beverts312/backstage-plugin-gcs-node@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-gcs-node@0.3.0

## 0.2.0

### Minor Changes

- [#420](https://github.com/beverts312/backstage-v2/pull/420) [`8dfca5a`](https://github.com/beverts312/backstage-v2/commit/8dfca5a7f8f3d014377ff3f2f3090b29c63df410) Thanks [@beverts312](https://github.com/beverts312)! - A scan only downloads files that changed. A broken file keeps the entities of its last good version, and no longer holds back the other files.

- [#418](https://github.com/beverts312/backstage-v2/pull/418) [`6003712`](https://github.com/beverts312/backstage-v2/commit/60037123bca169ca21bcace965d9cf0ef9c76367) Thanks [@beverts312](https://github.com/beverts312)! - Add `catalog-backend-module-gcs`, which adds the entities in YAML files in Google Cloud Storage buckets to the catalog. Each provider has a bucket, a pattern, the entities it may supply and a schedule.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`d843f2f`](https://github.com/beverts312/backstage-v2/commit/d843f2fcd857c72f57e1948a5f72bdf8bcaddff0), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b)]:
  - @beverts312/backstage-plugin-gcs-node@0.2.0
