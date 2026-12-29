---
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-s3-node': minor
'@beverts312/backstage-plugin-gcs-node': minor
---

Scans of media stores can have missing thumbnails and proxies made through Temporal, with
`media.ingest[].derive`, and so can the editors of an asset on its page. In `s3-node`,
`gcs-node` and `media-node`, `put` takes a stream with `ifMatch` too.
