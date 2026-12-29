---
'@beverts312/backstage-plugin-media-node': minor
---

Add stores for the files of media assets: buckets in S3, Wasabi and Google Cloud
Storage, and mounted folders. Plugins read, write and list all of them the same way
through `mediaStoresServiceRef`, and `media.stores` in the app config lists them.
