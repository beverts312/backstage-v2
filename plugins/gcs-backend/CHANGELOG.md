# @beverts312/backstage-plugin-gcs-backend

## 0.2.0

### Minor Changes

- [#102](https://github.com/beverts312/backstage-v2/pull/102) [`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13) Thanks [@beverts312](https://github.com/beverts312)! - Add Google Cloud Storage plugins. `gcs-node` gives backend plugins a
  `gcsServiceRef` service for the buckets in `gcs.buckets`, with checked keys,
  prefixes, size and content type limits. `gcs-backend` streams the objects of
  buckets whose `http` setting is `authenticated` or `public`, with `ETag`, 304
  and `Range` support and HTML and SVG served in a CSP sandbox.

### Patch Changes

- Updated dependencies [[`58a62de`](https://github.com/beverts312/backstage-v2/commit/58a62dee5e101bf0b7b1270ce238c7f85617be13)]:
  - @beverts312/backstage-plugin-gcs-node@0.2.0
