---
'@beverts312/backstage-plugin-s3-node': minor
'@beverts312/backstage-plugin-s3-backend': minor
---

Add Amazon S3 plugins. `s3-node` gives backend plugins an `s3ServiceRef`
service for the buckets in `s3.buckets`, with checked keys, prefixes, size and
content type limits, per-bucket regions and custom endpoints for S3-compatible
stores. `s3-backend` streams the objects of buckets whose `http` setting is
`authenticated` or `public`, with `ETag`, 304 and `Range` support and HTML and
SVG served in a CSP sandbox.
