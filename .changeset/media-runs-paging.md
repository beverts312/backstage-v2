---
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
---

Show older workflow runs on the media page with "Show more", and fix that the page failed with `413 Payload Too Large` if there were runs for many assets. `GET /workflow-runs` now takes a `limit`, which is 50 by default.
