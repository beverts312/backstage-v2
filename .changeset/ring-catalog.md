---
'@beverts312/backstage-plugin-catalog-backend-module-ring': minor
'@beverts312/backstage-plugin-ring': patch
'@beverts312/backstage-plugin-ring-common': patch
'@beverts312/backstage-plugin-ring-node': patch
---

Add `catalog-backend-module-ring`, with an entity for each doorbell and camera of the linked Ring
account. Listeners of `ringServiceRef` now also get `link` when the account can be used after a start.
