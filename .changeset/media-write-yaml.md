---
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-s3-node': minor
'@beverts312/backstage-plugin-gcs-node': minor
'@beverts312/backstage-plugin-catalog-repo-node': minor
'@beverts312/backstage-plugin-contacts-backend': patch
---

Scans of media stores can write YAML for the assets that they find, with
`media.ingest[].writeTo`: beside the files, in another store, or in a Git repo. Edits in
it stay when the files change. `put` in `s3-node`, `gcs-node` and `media-node` has
`ifMatch`, to only write over the version that you read, and `catalog-repo-node` has
`createBlobCache`.
