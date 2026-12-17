---
'@beverts312/backstage-plugin-gcs-node': minor
'@beverts312/backstage-plugin-gcs-backend': minor
---

Add Google Cloud Storage plugins. `gcs-node` gives backend plugins a
`gcsServiceRef` service for the buckets in `gcs.buckets`, with checked keys,
prefixes, size and content type limits. `gcs-backend` streams the objects of
buckets whose `http` setting is `authenticated` or `public`, with `ETag`, 304
and `Range` support and HTML and SVG served in a CSP sandbox.
