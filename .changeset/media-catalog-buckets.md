---
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-node': minor
---

S3 and Google Cloud Storage buckets in the catalog can be media stores, with `spec.media` on
their entities, and be scanned for assets. `media.buckets.locations` says from where such
entities may come. In `media-node`, `store` and `listStores` are now async, and
`MediaDeriver` needs `stores`.
