---
'@beverts312/backstage-plugin-pages-backend': minor
---

Add Google Cloud Storage as a place to keep uploaded assets. Set
`pages.assets.storage.type` to `gcs` and `pages.assets.storage.gcs.bucket`;
the backend reaches the bucket with Application Default Credentials. Uploads
stay in the database by default, and existing uploads are not moved when the
setting changes.
