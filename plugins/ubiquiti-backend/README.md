# ubiquiti-backend

The backend of the Ubiquiti UniFi plugin. It lets users see the live status of
the sites on the consoles in the app config, and the clients that are connected.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ubiquiti-backend'));
```

[ubiquiti-node](../ubiquiti-node/README.md#connecting-a-console) explains how to
connect a console. Without one, the plugin does nothing.

## Permissions

`ubiquiti.device.read` is to see the live status of devices, with their IP
addresses and firmware versions. `ubiquiti.client.read` is to see the clients
that are connected to a site, and `ubiquiti.client.import` to add them to the
catalog by pull request. `ubiquiti.client.import-direct` is to also do that
without one, with a commit to the base branch. `ubiquiti.entity.associate` is to
associate existing entities with a site, also by pull request. All are basic
permissions.

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in. In this repository, readers
may see both, and only admins may import and associate:

```yaml
ubiquiti:
  readers:
    - group:default/family
  admins:
    - group:default/home
```

The names and models of devices are in the catalog, so whoever can see the
catalog can see those.

## API

| Method and path                                              | Permission                  | Does                                                              |
| ------------------------------------------------------------ | --------------------------- | ----------------------------------------------------------------- |
| `GET /consoles/{console}/sites/{site}/devices`               | `ubiquiti.device.read`      | The devices of a site and their status                            |
| `GET /consoles/{console}/sites/{site}/clients`               | `ubiquiti.client.read`      | The clients that are connected now                                |
| `POST /consoles/{console}/sites/{site}/imports/preview`      | `ubiquiti.client.import`    | The files an import would add, and what is wrong with it          |
| `POST /consoles/{console}/sites/{site}/imports`              | `ubiquiti.client.import`    | Add the clients, by pull request or directly                      |
| `POST /consoles/{console}/sites/{site}/associations/preview` | `ubiquiti.entity.associate` | What associating entities would change, and what is wrong with it |
| `POST /consoles/{console}/sites/{site}/associations`         | `ubiquiti.entity.associate` | Open a pull request that associates entities, or undoes that      |

An unknown console or site gives a 404. A console that is offline or refuses the
API key gives a 503, and the log has the reason.

### Clients in the catalog

Each client has a `catalog.status`, by its MAC address:

| Status            | Means                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `in-catalog`      | An entity has it as `ubiquiti.beverts312.io/client-mac`, or in the site's associations file   |
| `in-pull-request` | An open pull request in the catalog repo, from a branch that starts with `ubiquiti/`, adds it |
| `not-in-catalog`  | Neither                                                                                       |
| `unknown`         | No entity was found, but the catalog repo can't be read. The log has the reason               |

`entityRef` is missing for an entity that the caller may not read, so they learn
that the client is in the catalog, but not as what. The catalog repo is read at
most every 30 seconds. It is the one in `ubiquiti.catalogRepo`; without that,
only the annotation counts.

### Importing clients

An import adds a `Resource` for each client to the repo in
`ubiquiti.catalogRepo`, at `<path>/<console>-<site>/<name>.yaml`. The default
`path` is `ubiquiti`. The backend needs credentials for the repo in
`integrations.github` that can write contents and pull requests.

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"clients": [{"macAddress": "00:00:5e:00:53:13", "name": "doorbell", "title": "Doorbell", "type": "network-device", "owner": "group:default/home"}]}' \
  http://localhost:7007/api/ubiquiti/consoles/home/sites/default/imports
```

- There is **one pull request for the whole selection**, or none if anything is
  wrong with it. The base branch isn't written to.
- With `"direct": true` next to `clients`, there is **one commit on the base
  branch** instead. This needs `ubiquiti.client.import-direct` too. It is never
  forced. If the branch only takes pull requests, it gives a 409. The catalog is
  asked to read its locations in the repo again at once.
- A client has to be connected now, by wire or wirelessly, and not already be in
  the catalog, the repo or an open pull request. Its name has to be free in all
  three, and its owner, system and place have to be in the catalog.
- `place` is optional. It is the ref of a building, room or outdoor place from the
  [places plugin](../places/README.md), such as `place:default/home-office`, and
  becomes the entity's `places.beverts312.io/located-in` annotation.
- `kasaType` is optional: `plug`, `power-strip`, `switch` or `dimmer`. The entity is then a `Device` of that type
  for the [smart home plugin](../kasa-node/README.md#connecting-your-devices) instead of a `Resource`, and `type` isn't
  used. The folder has to allow the kind `Device`.
- Sending the same import again gives the pull request that is already open.
- GitHub shows the token's account as the author, so the pull request or commit
  says who asked for it. Only users can import, not other services.
- Every attempt is an audit event, `ubiquiti.client-import`, with the user, the
  clients and the outcome. That includes refused ones.
- Without `ubiquiti.catalogRepo`, these give a 501. If GitHub fails, they give a
  503, and the log has the reason.

Your catalog has to have the folder as a location for merged clients to show up.
[Choose a catalog repo](../ubiquiti/README.md#3-choose-a-catalog-repo) has the
config, and what the token needs.

### Associating entities

This records in the same repo that existing entities belong to a site, or
removes that. Each can also be linked to a connected client.

```sh
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"changes": [{"entityRef": "resource:default/tv", "action": "associate", "clientMac": "00:00:5e:00:53:12"}, {"entityRef": "resource:default/nas", "action": "remove"}]}' \
  http://localhost:7007/api/ubiquiti/consoles/home/sites/default/associations
```

Every entity in the catalog can be associated, except UniFi sites and devices.
The backend picks where to record each one:

| Entity                                                                          | Recorded in                                                                                                      |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Has a file on the repo's base branch, by its `backstage.io/managed-by-location` | That file, as [annotations](../catalog-backend-module-ubiquiti/README.md#associating-other-entities-with-a-site) |
| Any other, such as one from another plugin or repo                              | The site's associations file, which is made for the first one                                                    |

- There is **one pull request for the whole request**, or none if anything is
  wrong with it. Only the lines for these entities change, and the preview gives
  them as a diff.
- The caller has to be able to read each entity in the catalog. One that is gone
  from the catalog can still be removed from the site.
- An entity in another site has to be removed from there first.
- A client has to be connected now, and not be linked to another entity. To link
  an entity that is in the site already, associate it again with the client.
- Removing an entity also removes its link to a client.
- Two open pull requests that change the same associations file can conflict.
  After merging one, close the other and send it again.
- Every attempt is an audit event, `ubiquiti.entity-associate`. Errors, and
  sending the same request again, are as for imports.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-ubiquiti-common`.
