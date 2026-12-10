# @beverts312/backstage-plugin-cloud-resources

Pages and cards for cloud resources in the Backstage catalog: `Resource`
entities with a cloud resource `spec.type` (`account`, `network`, `bucket`,
`database`, …) and an optional `spec.vendor` (`aws`, `google`, `azure`,
`cloudflare`, `github`, …).

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`, which
validates these entities and emits their relations.

## Installation

```bash
yarn --cwd packages/app add @beverts312/backstage-plugin-cloud-resources
```

Apps that use package discovery (`app.packages: all`) pick it up
automatically.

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
