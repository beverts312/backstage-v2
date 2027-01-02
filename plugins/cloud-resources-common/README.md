# @beverts312/backstage-plugin-cloud-resources-common

Shared contract for the Cloud Resources plugin, used by
`@beverts312/backstage-plugin-cloud-resources` (frontend) and
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`.

## Exports

- **Constants** (`constants.ts`): `CLOUD_RESOURCES_PLUGIN_ID`.
- **Types** (`types.ts`): `CLOUD_RESOURCE_TYPES` (the `spec.type` allow-list),
  `CloudResourceType`, `isCloudResourceType`.
- **Schemas** (`schemas.ts`): zod schemas for the `spec` of each type
  (`cloudResourceSchemas`), the common fields (`commonFieldsSchema`) and entity
  references (`entityRefSchema`). Every field is optional, and keys outside the
  schema, such as `owner`, are kept.
- **Vendors** (`vendors.ts`): `CLOUD_VENDORS` (`aws`, `google`, `azure`,
  `cloudflare`, `github`), `getVendor` and `getResourceTerm`. Each vendor has a
  display name, an icon id, per-type terms and a `consoleUrl` builder. Unknown
  `spec.vendor` values are allowed and get a generic fallback.
- **Entity helpers** (`entity.ts`): `isCloudResource(entity)` and
  `getCloudResourceSpec(entity)`, which parses the spec against its type's
  schema and returns the data or the validation error.
- **Edges** (`edges.ts`): `getResourceEdges(entity)` returns the typed,
  directed edges declared by a resource's reference fields (`contains`,
  `attached-to`, `routes-to`, `peers-with`, `triggers`, `publishes-to`,
  `encrypted-by`, `runs-as`, `can-access`, `dead-letters-to`, `protects`), for diagrams.
  `RESOURCE_EDGE_FIELDS` lists which field produces which kind, and the
  catalog processor derives its relations from the same edges.
