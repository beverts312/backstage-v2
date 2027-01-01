---
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
---

A new kind, `MediaCollection`, groups media assets: an asset is in a collection if its `spec.relatedTo` names it. Like an asset, a collection can have `spec.access`. **Before you allow the kind in the catalog's rules, make your permission policy cover it**, as in the README of the catalog module. Otherwise everyone sees restricted collections.
