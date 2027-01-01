---
'@beverts312/backstage-plugin-media': minor
---

The new tab `/media/collections` shows the collections, and lets those with `media.collection.create` create one. The card **Media** is on the pages of collections too, to see and add their assets. If you set the filter of `entity-card:media/related`, add `mediacollection` to it. `MediaApi` has the new method `createCollection`. Update the frontend and the backend together. That card now also shows and counts assets without `capturedAt`, and its dialog those without a title. They were missing.
