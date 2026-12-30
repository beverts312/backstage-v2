---
'@beverts312/backstage-plugin-ring-common': minor
'@beverts312/backstage-plugin-ring-node': minor
---

Add Ring libraries. `ring-node` gives backend plugins a `ringServiceRef` service with the doorbells and
cameras of a Ring account: their events, recordings, snapshots and live video, through Ring's
official API. It can't link an account yet. `ring-common` has the types, permissions and entity
helpers.
