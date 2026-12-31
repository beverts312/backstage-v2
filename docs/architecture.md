# Architecture

One repo has the app, its backend and all of its own plugins, as Yarn workspaces.

| Folder                 | What is in it                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `packages/app`         | The frontend, on Backstage's new frontend system                                    |
| `packages/backend`     | The production backend, on the new backend system. It also serves the frontend      |
| `packages/dev-backend` | A backend with example data, mock users and fake devices, for development and tests |
| `plugins`              | The plugins. Most are published to npm as `@beverts312/*`                           |
| `temporal`             | Temporal and a worker, for background jobs such as importing cloud resources        |
| `deploy`               | The production stack                                                                |

## Plugins

A feature is usually split into several packages, named after their role:

- `<name>`: the frontend.
- `<name>-backend`: the HTTP API.
- `<name>-common`: types and permissions that both sides use.
- `<name>-node`: a service or extension point for other backend plugins.
- `<name>-react`: components for other frontend plugins.
- `<host>-backend-module-<name>`: adds the feature to another plugin's backend,
  such as the catalog, search or the scaffolder.

Each plugin that serves `/openapi.json` has an API entity in the catalog, `<plugin ID>-api`, which
`packages/backend/src/backstageApis.ts` adds. `createOpenApiRouter` serves that file. For a new plugin, also add
the entity to `providesApis` in `catalog-info.yaml`.

## Smart home

Lights, switches, thermostats, sensors and cameras of every vendor share one frontend, API and set of
permissions, and are `Device` entities in the catalog. For each vendor there is only:

- `<vendor>-node`: the connection to its devices or cloud, with its limits.
- `smart-home-backend-module-<vendor>`: tells the smart home backend what its devices do, and changes them.
- `catalog-backend-module-<vendor>`: adds its devices to the catalog. Kasa has none, as its entities are
  written by hand.

What a user may do depends on what a device can do, and not on its vendor. Ring also has plugins of its own,
for its account, events and exports. To add a vendor, follow
[the guide](../plugins/smart-home-node/README.md#adding-a-vendor).

## Where data comes from

- **Catalog:** entities are in the private `beverts312/catalog` repo, and in the
  `catalog-info.yaml` of each GitHub repo. Backstage finds those by itself.
  Production can also read a Google Cloud Storage bucket; see
  [Entities from a bucket](bucket-catalog.md).
- **Database:** Postgres in production, and SQLite in memory for development.
- **Media:** the files of media assets are in buckets or a mounted folder, and the assets
  themselves in the catalog; see [Media assets](media/index.md).
- **Documentation:** a private Google Cloud Storage bucket; see
  [TechDocs](techdocs.md).

## Access

People sign in with Google, and have to match a user in the catalog. What they may
do is decided by the policy in `plugins/permission-backend-module-app-policy`. Most
plugins have a list of admins in `app-config.yaml`.
