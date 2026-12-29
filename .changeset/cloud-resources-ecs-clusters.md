---
'@beverts312/backstage-plugin-cloud-resources': patch
'@beverts312/backstage-plugin-cloud-resources-common': patch
---

Call ECS clusters "ECS cluster" instead of "EKS cluster". `getResourceTerm` takes the resource's `externalId` to tell them apart, and vendors can have a `termFor` for this.
