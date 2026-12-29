---
'@beverts312/backstage-plugin-s3-node': minor
'@beverts312/backstage-plugin-gcs-node': minor
---

Add `signedReadUrl` to buckets, for a URL that reads an object straight from the store
for a short time.

In `s3-node`, a bucket can also have its own `endpoint`, `forcePathStyle` and
`credentials`, so that buckets on AWS and in other stores, such as Wasabi, work side by
side. `list` takes `recursive`, to list objects at any depth.
