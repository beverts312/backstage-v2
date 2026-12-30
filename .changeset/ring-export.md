---
'@beverts312/backstage-plugin-ring': minor
'@beverts312/backstage-plugin-ring-backend': minor
'@beverts312/backstage-plugin-ring-common': minor
---

Copy the recordings of chosen events to any S3 or Cloud Storage bucket in the catalog. It needs the
permissions `ring.recording.export` and `storage.object.write`. `ring-backend` now needs `storage-node`'s
service, with the credentials in `storage`.
