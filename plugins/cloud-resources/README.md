# @beverts312/backstage-plugin-cloud-resources

Pages and cards for cloud resources in the Backstage catalog: `Resource`
entities with a cloud resource `spec.type` (`account`, `network`, `bucket`,
`database`, …) and an optional `spec.vendor` (`aws`, `google`, `azure`,
`cloudflare`, `github`, …).

See the [field reference](docs/field-reference.md) for every type, its fields
and the relations it produces. Example resources for each type are in
[`packages/dev-backend/examples/cloud-resources.yaml`](../../packages/dev-backend/examples/cloud-resources.yaml).

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`, which
validates these entities and emits their relations.

## Installation

Both halves are needed: the frontend plugin shows the resources, and the
catalog module validates them and emits the relations the pages rely on.

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-cloud-resources
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-cloud-resources
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically. Add the module to your backend in
`packages/backend/src/index.ts`:

```ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-cloud-resources'),
);
```

Then add `Resource` entities with a cloud resource `spec.type` to the catalog;
see the [field reference](docs/field-reference.md). The catalog must allow the
`Resource` kind (`catalog.rules`).

## Entity cards

Three cards go on the catalog entity overview. Each is filtered to cloud
resources, so other resources keep the default page. Like any entity card,
they can be moved or hidden in `app-config.yaml`.

| Extension                                       | Shows                                                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-card:cloud-resources/overview`          | Vendor, account, region, environment, ID and a console link. The link comes from the vendor registry and falls back to the first `metadata.links` entry. |
| `entity-card:cloud-resources/details`           | The fields specific to the type, such as a certificate's expiry or a database's engine and version.                                                      |
| `entity-card:cloud-resources/related-resources` | Lives in, contains, depends on and used by, from the catalog relations.                                                                                  |

## Account page and vendor filter

| Extension                                | Shows                                                                                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `entity-content:cloud-resources/account` | A **Resources** tab on `account` resources. It lists the account's resources (`hasPart`) grouped by type, filterable by vendor, region and environment, with breadcrumbs from the top-level account (following `parent`) and the child accounts. |
| `catalog-filter:cloud-resources/vendor`  | A **Vendor** filter in the catalog index sidebar, on `spec.vendor`.                                                                                                                                                                              |

Certificates that have expired, or expire within 30 days, are flagged in the
account tab and on the certificate details card.

The catalog index has no extension point for adding columns in the new frontend
system, so there is no vendor column there; use the filter, or the account tab.

## Development

Run `yarn start` in this package to serve the plugin on its own.
