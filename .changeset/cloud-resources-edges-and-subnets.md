---
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
---

Add typed edges and subnet placement for cloud resources.

- `getResourceEdges(entity)` returns the typed, directed edges declared by a resource's reference fields (`contains`, `attached-to`, `routes-to`, `peers-with`, `triggers`, `publishes-to`, `encrypted-by`, `runs-as`, `dead-letters-to`). `RESOURCE_EDGE_KINDS` and `RESOURCE_EDGE_FIELDS` list the kinds and which field produces each.
- `database`, `cache`, `cluster`, `function` and `load-balancer` resources take an optional `subnets[]` list of subnet references. The catalog processor emits `dependsOn` / `dependencyOf` for each.
- The processor now derives its relations from `getResourceEdges`. The relations it emits are unchanged, except that it skips values in fields outside a type's schema that aren't references, where it used to throw.
