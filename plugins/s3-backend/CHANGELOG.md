# @beverts312/backstage-plugin-s3-backend

## 0.2.0

### Minor Changes

- [#108](https://github.com/beverts312/backstage-v2/pull/108) [`ec6e592`](https://github.com/beverts312/backstage-v2/commit/ec6e592316b07c5a2622f4215c84b1579c87e661) Thanks [@beverts312](https://github.com/beverts312)! - Add Amazon S3 plugins. `s3-node` gives backend plugins an `s3ServiceRef`
  service for the buckets in `s3.buckets`, with checked keys, prefixes, size and
  content type limits, per-bucket regions and custom endpoints for S3-compatible
  stores. `s3-backend` streams the objects of buckets whose `http` setting is
  `authenticated` or `public`, with `ETag`, 304 and `Range` support and HTML and
  SVG served in a CSP sandbox.

### Patch Changes

- Updated dependencies [[`ec6e592`](https://github.com/beverts312/backstage-v2/commit/ec6e592316b07c5a2622f4215c84b1579c87e661)]:
  - @beverts312/backstage-plugin-s3-node@0.2.0
