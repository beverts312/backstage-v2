---
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources': minor
---

Show who may act as an identity and what it can access on its page, and which identities can access a resource on that resource's page. `access[]` and the identities in `trustedBy[]` are now catalog relations, and edges in diagrams: a new `can-access` kind with the level as its label, and `runs-as`.
