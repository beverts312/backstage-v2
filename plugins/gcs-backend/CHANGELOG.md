# @beverts312/backstage-plugin-gcs-backend

## 0.4.0

### Patch Changes

- [#656](https://github.com/beverts312/backstage-v2/pull/656) [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693) Thanks [@beverts312](https://github.com/beverts312)! - Security: XML objects of all types, such as `application/xml` and `text/xml`, are now served in the CSP sandbox, as HTML and SVG were. Before, a script in one could use the session of a Backstage user who opened it.
- Updated dependencies [[`5695c5a`](https://github.com/beverts312/backstage-v2/commit/5695c5a1a6071529532fd4c01dbaebd7626f25fa), [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693)]:
  - @beverts312/backstage-plugin-gcs-node@0.4.0

## 0.3.0

### Minor Changes

- [#592](https://github.com/beverts312/backstage-v2/pull/592) [`51b057e`](https://github.com/beverts312/backstage-v2/commit/51b057e655aef18e207b5cc20fe5476092b10615) Thanks [@beverts312](https://github.com/beverts312)! - Serve an OpenAPI spec at `/openapi.json`, so the API can be added to the catalog.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-gcs-node@0.3.0

## 0.2.0

### Minor Changes

- [#102](https://github.com/beverts312/backstage-v2/pull/102) [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13) Thanks [@beverts312](https://github.com/beverts312)! - Add Google Cloud Storage plugins. `gcs-node` gives backend plugins a
  `gcsServiceRef` service for the buckets in `gcs.buckets`, with checked keys,
  prefixes, size and content type limits. `gcs-backend` streams the objects of
  buckets whose `http` setting is `authenticated` or `public`, with `ETag`, 304
  and `Range` support and HTML and SVG served in a CSP sandbox.

### Patch Changes

- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13), [`35bee49`](https://github.com/beverts312/backstage-v2/commit/35bee49e6ad3210d8fae585c58fea8aa9f2a47ca), [`d843f2f`](https://github.com/beverts312/backstage-v2/commit/d843f2fcd857c72f57e1948a5f72bdf8bcaddff0), [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b)]:
  - @beverts312/backstage-plugin-gcs-node@0.2.0
