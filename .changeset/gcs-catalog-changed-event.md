---
'@beverts312/backstage-plugin-catalog-backend-module-gcs': minor
---

Files that a plugin changed are read right away, if it publishes an event with `GCS_OBJECTS_CHANGED_TOPIC`. If plugins deleted the last files that way, their entities are removed.
