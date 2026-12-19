---
'@beverts312/backstage-plugin-cloud-resources-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
'@beverts312/backstage-plugin-cloud-resources': minor
---

Add the `api-gateway`, `stream`, `container-service`, `warehouse` and `filesystem` cloud resource types.

- `api-gateway`: `protocol`, `endpoint`, `domains[]` and `backends[]`, which route to each backend.
- `stream`: `engine`, `partitions`, `retention`, `consumers[]` and `encryptionKey`. Each consumer `dependsOn` the stream, as topic subscribers do.
- `container-service`: `image`, `desiredCount`, `cluster`, `subnets[]` and `identity`.
- `warehouse`: `engine`, `endpoint`, `encryptionKey` and `subnets[]`.
- `filesystem`: `protocol` (`nfs` or `smb`), `throughput`, `encryptionKey` and `subnets[]`.

The vendor registry has terms for the new types, and the details card shows their fields.

Cloud Run services are now `container-service` resources. Google's term for `function` changes from "Cloud Run service" to "Cloud Run function", and `container-service` is "Cloud Run service". Existing Cloud Run services with `type: function` keep working, but show as "Cloud Run function" until you change their type to `container-service`.
