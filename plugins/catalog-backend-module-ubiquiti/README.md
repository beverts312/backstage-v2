# catalog-backend-module-ubiquiti

Adds the sites, routers, switches and access points of your Ubiquiti UniFi
consoles to the Backstage catalog, and relates other entities to a site.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-ubiquiti'),
);
```

[ubiquiti-node](../ubiquiti-node/README.md#connecting-a-console) explains how to
connect a console. Without one, only the annotation below works.

## Configuration

All of these are optional:

```yaml
ubiquiti:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to read the consoles. The default is every 30 minutes.
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 2 }
    # How often to read the associations files. The default is every 5 minutes.
    associationsSchedule:
      frequency: { minutes: 5 }
      timeout: { minutes: 2 }
  # The repo with the associations files, and where imported clients go. The
  # default is not to use one.
  catalogRepo:
    url: https://github.com/me/catalog
    branch: main
    path: ubiquiti
    associationsPath: ubiquiti-associations
```

The repo is read with the credentials in `integrations.github`.

## Entities

All of them are of kind `Resource`:

| `spec.type`             | Name                                  | Depends on |
| ----------------------- | ------------------------------------- | ---------- |
| `ubiquiti-site`         | `ubiquiti-site-<console>-<site>`      |            |
| `ubiquiti-router`       | `ubiquiti-router-<MAC address>`       | its site   |
| `ubiquiti-switch`       | `ubiquiti-switch-<MAC address>`       | its site   |
| `ubiquiti-access-point` | `ubiquiti-access-point-<MAC address>` | its site   |

`<console>` is its name in `ubiquiti.consoles`, and `<site>` UniFi's internal
reference for the site, such as `default`. The title is the name in UniFi.
Renaming something there changes the title, and never the entity ref.

Entities don't have a device's state, IP address or firmware version, which
change too often. Connected clients are never added.

## Associating other entities with a site

There are two ways. Both make the entity depend on the site.

**An annotation**, on an entity of any kind:

```yaml
metadata:
  annotations:
    ubiquiti.beverts312.io/site: resource:default/ubiquiti-site-home-default
```

**The site's associations file**, for entities that you can't annotate, such as
ones from another plugin. It is `<console>-<site>.yaml` in `associationsPath`:

```yaml
# ubiquiti-associations/home-default.yaml
site: resource:default/ubiquiti-site-home-default
entities:
  - ref: resource:default/hue-bridge-home
    clientMac: '00:00:5e:00:53:02' # optional: the client it is in UniFi
```

This is not an entity, so keep the folder out of your catalog locations.

## When something can't be read

- While a console is offline or gives an incomplete list, its entities stay as
  they are.
- If the repo can't be read, or a file is not valid, the last good associations
  stay, also after a restart, and an error is logged. A site without a file has
  none.
- When a console is removed from the config, its entities are removed too,
  unless `catalog.orphanProviderStrategy` is `keep`.
