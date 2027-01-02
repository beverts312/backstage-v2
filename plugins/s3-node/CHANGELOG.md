# @beverts312/backstage-plugin-s3-node

## 0.3.1

### Patch Changes

- [#656](https://github.com/beverts312/backstage-v2/pull/656) [`c24d859`](https://github.com/beverts312/backstage-v2/commit/c24d8596aa0ccf18b4f49711db7b5ba635ea4693) Thanks [@beverts312](https://github.com/beverts312)! - Security: XML objects of all types, such as `application/xml` and `text/xml`, are now served in the CSP sandbox, as HTML and SVG were. Before, a script in one could use the session of a Backstage user who opened it.

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- [#470](https://github.com/beverts312/backstage-v2/pull/470) [`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925) Thanks [@beverts312](https://github.com/beverts312)! - `put` in `s3-node`, `gcs-node` and `media-node` has `ifMatch`, to only write over the version
  that you read, also for a stream. `catalog-repo-node` has `createBlobCache`.

- [#108](https://github.com/beverts312/backstage-v2/pull/108) [`ec6e592`](https://github.com/beverts312/backstage-v2/commit/ec6e592316b07c5a2622f4215c84b1579c87e661) Thanks [@beverts312](https://github.com/beverts312)! - Add Amazon S3 plugins. `s3-node` gives backend plugins an `s3ServiceRef`
  service for the buckets in `s3.buckets`, with checked keys, prefixes, size and
  content type limits, per-bucket regions and custom endpoints for S3-compatible
  stores. `s3-backend` streams the objects of buckets whose `http` setting is
  `authenticated` or `public`, with `ETag`, 304 and `Range` support and HTML and
  SVG served in a CSP sandbox.

- [#440](https://github.com/beverts312/backstage-v2/pull/440) [`d843f2f`](https://github.com/beverts312/backstage-v2/commit/d843f2fcd857c72f57e1948a5f72bdf8bcaddff0) Thanks [@beverts312](https://github.com/beverts312)! - Add `signedReadUrl` to buckets, for a URL that reads an object straight from the store
  for a short time.

  In `s3-node`, a bucket can also have its own `endpoint`, `forcePathStyle` and
  `credentials`, so that buckets on AWS and in other stores, such as Wasabi, work side by
  side. `list` takes `recursive`, to list objects at any depth.

- [#464](https://github.com/beverts312/backstage-v2/pull/464) [`6e4e91c`](https://github.com/beverts312/backstage-v2/commit/6e4e91c90d2f5f4de0cacc244b865fce4480e95b) Thanks [@beverts312](https://github.com/beverts312)! - Add `createS3Bucket` and `createGcsBucket`, for plugins that use buckets which are not in
  the config, and export `readGcsCredentials`.
