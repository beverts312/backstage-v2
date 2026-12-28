---
'@beverts312/backstage-plugin-temporal-backend': minor
'@beverts312/backstage-plugin-temporal-common': minor
'@beverts312/backstage-plugin-temporal-node': minor
---

Add `temporal-backend`, an API to browse self-hosted Temporal clusters, starting
with their namespaces, and `temporal-common` with its permissions and API
client. `temporal-node` can list and describe namespaces and link to schedules.
It no longer gives plugins the `temporal-system` namespace unless a connection
lists it.
