# @beverts312/backstage-plugin-ubiquiti

Shows Ubiquiti UniFi sites, routers, switches and access points on their entity
pages, with their live status. Connected clients can be imported into the
catalog by pull request. Built on the new frontend system.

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
[say who may see the live status and import clients](../ubiquiti-backend/README.md#permissions).
Importing also needs a [catalog repo](../ubiquiti-backend/README.md).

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

## Clients

Sites have a **Clients** tab (`entity-content:ubiquiti/clients`) with everything
that is connected now, and whether it is in the catalog.

![Connected clients](docs/clients.png)

Users with `ubiquiti.client.import` can add clients to the catalog:

1. Select some, and choose **Import**.
2. Set an owner and a type for all of them, and check their names.
3. **Preview** shows the files, or marks what is wrong with a client.
4. **Open pull request** adds the files to the catalog repo. If that fails,
   everything stays as it was, to try again.

At most 50 can be imported at a time. Some clients are different:

- Phones and laptops often use a randomized MAC address, which can change.
  These are marked, and "select all" leaves them out.
- VPN and Teleport clients have no MAC address of their own, so they can't be
  imported.
- If the catalog repo can't be read, clients that aren't in the catalog can't be
  imported, as they may already be in a pull request.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
and in this package, and open
`/catalog/default/resource/ubiquiti-site-home-default`. No console is needed: the
dev backend has a fake one.
