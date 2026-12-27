# @beverts312/backstage-plugin-ubiquiti

Shows Ubiquiti UniFi sites, routers, switches and access points on their entity
pages, with their live status. Built on the new frontend system.

![A site](docs/site.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-ubiquiti
yarn --cwd packages/backend add @beverts312/backstage-plugin-ubiquiti-backend @beverts312/backstage-plugin-catalog-backend-module-ubiquiti
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ubiquiti-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-ubiquiti'),
);
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically.

Then [connect a console](../ubiquiti-node/README.md#connecting-a-console), and
[say who may see the live status](../ubiquiti-backend/README.md#permissions).

## Cards

| Extension                              | On                               | Shows                                                       |
| -------------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| `entity-card:ubiquiti/site-overview`   | sites                            | The console, and how many devices there are                 |
| `entity-card:ubiquiti/site-devices`    | sites                            | Each device, with its live status                           |
| `entity-card:ubiquiti/site-associated` | sites                            | Other entities that belong to the site, and any now missing |
| `entity-card:ubiquiti/device`          | routers, switches, access points | Status, model, firmware and addresses, and the site         |

- The live status is refreshed every 30 seconds while the page is visible.
- Without it, because the console is offline or the user may not see it, the
  cards say so and still show what is in the catalog.

They are on the entities that
[catalog-backend-module-ubiquiti](../catalog-backend-module-ubiquiti/README.md)
provides. Its README also explains how to associate other entities with a site.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
and in this package, and open
`/catalog/default/resource/ubiquiti-site-home-default`. No console is needed: the
dev backend has a fake one.
