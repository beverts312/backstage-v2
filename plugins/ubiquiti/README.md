# @beverts312/backstage-plugin-ubiquiti

Shows Ubiquiti UniFi sites, routers, switches and access points on their entity
pages, with their live status. Connected clients can be imported into the
catalog, by pull request or directly, and existing entities associated with a site. Built on the new frontend system.

![A site](docs/site.png)

## Getting started

From a console that Backstage doesn't know yet to a merged pull request that
adds its clients to the catalog.

### 1. Install the plugins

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
plugin automatically. The app in this repository has all of this.

### 2. Connect the console

Follow [Connecting a console](../ubiquiti-node/README.md#connecting-a-console)
to make an API key that can only view, and to get the console's certificate.
Then add it to the config:

```yaml
ubiquiti:
  consoles:
    - name: home
      host: ${UNIFI_HOST}
      certificate:
        $file: ./unifi.pem
      apiKey: ${UNIFI_API_KEY}
  # Who may see the live status and the clients. Nobody, until you say so.
  readers:
    - group:default/family
  # Who may also import clients, and associate entities.
  admins:
    - group:default/home
  # Who owns the sites and devices.
  catalog:
    owner: group:default/home
```

`readers` and `admins` are read by this repository's permission policy. With
another policy,
[decide there](../ubiquiti-backend/README.md#permissions) who gets what.

Restart the backend. The sites are in the catalog as resources, named
`ubiquiti-site-<console>-<site>`. If a site says that the console can't be
reached, the backend log has the reason.

This is enough to see everything. The next step is only for importing and
associating.

### 3. Choose a catalog repo

Everything that this plugin adds goes to one GitHub repo. It opens pull requests,
and admins can also import clients without one:

```yaml
ubiquiti:
  catalogRepo:
    url: https://github.com/me/catalog

integrations:
  github:
    - host: github.com
      token: ${GITHUB_TOKEN}

catalog:
  locations:
    # Repeat the ones you have: this list replaces that in other config files.
    - type: url
      target: https://github.com/me/catalog/blob/main/ubiquiti/**/*.yaml
      rules:
        - allow: [Resource]
```

The token needs to write to that repo: **Contents** and **Pull requests** for a
fine-grained token, or the `repo` scope for a classic one. It only writes to
the base branch when someone chooses **Import directly**. To never allow that,
protect the branch. If it is protected and you do want it, the token's account
has to be able to bypass that.

| In the repo                                   | Has                                                         | A catalog location |
| --------------------------------------------- | ----------------------------------------------------------- | ------------------ |
| `ubiquiti/<console>-<site>/<name>.yaml`       | An entity for each imported client, with its MAC address    | Yes                |
| `ubiquiti-associations/<console>-<site>.yaml` | Which entities are in a site, for those without a file here | No                 |
| The files of other entities                   | Annotations, for entities that are associated with a site   | As they are        |

The catalog logs a warning that the location was not found until the first
import is merged, as the folder is empty.
[Both folders can be changed](../catalog-backend-module-ubiquiti/README.md#configuration).

**MAC addresses identify devices, and the names of clients often say whose they
are.** Use a private repo if that shouldn't be public.

### 4. Import a client

Open a site, choose **Clients**, select one and choose **Import**. After the
preview, open a pull request and merge it, or choose **Import directly**. The client is in the catalog when Backstage has
read the folder again, which takes a few minutes.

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
provides.

### Associating entities

Users with `ubiquiti.entity.associate` can change which other entities belong to
a site, on its **Associated entities** card:

- **Associate entities** searches the catalog. Pick up to 50 of any kind, also
  ones that another plugin provides. UniFi sites and devices can't be picked.
- **Remove** takes one out of the site.

![Changes to associate two entities](docs/associate.png)

Both show the changes first, and whether each entity is recorded in its own file
or in the site's associations file. The
[backend's README](../ubiquiti-backend/README.md#associating-entities) says
which. The card changes when the pull request is merged and the catalog has read
the files again. An entity that was put in the site in another way, such as by
hand in another repo, can only be removed there.

## Devices

Sites have a **Devices** tab (`entity-content:ubiquiti/devices`) with a table of their
routers, switches and access points: the model, live status, addresses and firmware of each.
Without the live status, it shows what is in the catalog.

## On floor plans

With the [places](../places/README.md) plugin, clicking a router, switch or access point on a floor plan opens an overlay with its live status.

## Clients

Sites have a **Clients** tab (`entity-content:ubiquiti/clients`) with everything
that is connected now, and whether it is in the catalog.

![Connected clients](docs/clients.png)

Users with `ubiquiti.client.import` can add clients to the catalog:

1. Select some, and choose **Import**.
2. Set an owner and a type for all of them, and check their names. With the
   [places plugin](../places/README.md), you can also choose the building, room or yard
   that each one is in. It is then listed there, and has a **Located in** card.
   If the catalog has systems, you can choose one for each client too. Choose
   under **Kasa device** what it is, for TP-Link plugs, strips, switches and dimmers that the
   [smart home plugin](../kasa-node/README.md#connecting-your-devices) should have.
3. **Preview** shows the files, or marks what is wrong with a client.
4. **Open pull request** adds the files to the catalog repo. If that fails,
   everything stays as it was, to try again.
5. Users with `ubiquiti.client.import-direct`, such as admins, can choose
   **Import directly** instead. That commits the files to the base branch, and
   has the catalog read them soon.

At most 50 can be imported at a time. Some clients are different:

- Phones and laptops often use a randomized MAC address, which can change.
  These are marked, and "select all" leaves them out.
- VPN and Teleport clients have no MAC address of their own, so they can't be
  imported.
- If the catalog repo can't be read, clients that aren't in the catalog can't be
  imported, as they may already be in a pull request.

A client that is in the catalog under another name doesn't have to be imported:
**Link to existing entity** gives that entity the client's MAC address, and
associates it with the site. This needs `ubiquiti.entity.associate`.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
and in this package, and open
`/catalog/default/resource/ubiquiti-site-home-default`. No console is needed: the
dev backend has a fake one.

The e2e tests also run in CI. To run only them, from the root directory:

```sh
E2E_ONLY=ubiquiti yarn test:e2e --project=@beverts312/backstage-plugin-ubiquiti
```

They import and associate against the fake console and a fake GitHub, and start
a dev backend for it on a port of its own.
