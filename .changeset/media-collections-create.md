---
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
---

`POST /api/media/collections` creates a `MediaCollection`. Its YAML goes to `collections/<name>/collection.yaml` in `media.defaults.entityBucket`, and the catalog reads it from there. It takes the new permission `media.collection.create`, so allow that in your permission policy. **Whoever can write to the bucket can now also add collections.**
