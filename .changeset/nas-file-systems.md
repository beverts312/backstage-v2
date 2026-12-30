---
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-storage': minor
'@beverts312/backstage-plugin-storage-backend': minor
'@beverts312/backstage-plugin-storage-common': minor
'@beverts312/backstage-plugin-storage-node': minor
---

Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

`StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
`listFilesystems`, which other implementations need too.
