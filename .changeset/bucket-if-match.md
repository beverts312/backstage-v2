---
'@beverts312/backstage-plugin-s3-node': minor
'@beverts312/backstage-plugin-gcs-node': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-catalog-repo-node': minor
'@beverts312/backstage-plugin-contacts-backend': patch
---

`put` in `s3-node`, `gcs-node` and `media-node` has `ifMatch`, to only write over the version
that you read, also for a stream. `catalog-repo-node` has `createBlobCache`.
