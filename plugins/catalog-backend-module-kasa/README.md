# catalog-backend-module-kasa

Adds your TP-Link Kasa plugs, power strips, wall switches and dimmers to the
Backstage catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-kasa'));
```

[kasa-node](../kasa-node/README.md#connecting-devices) explains how to connect
devices. Without any, the module does nothing.

## Configuration

Both are optional:

```yaml
kasa:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to compare everything. The default is every 10 minutes.
    schedule:
      frequency: { minutes: 10 }
      timeout: { minutes: 1 }
```

## Entities

Each device is a `Resource`:

| `spec.type`        | What                                                         |
| ------------------ | ------------------------------------------------------------ |
| `kasa-plug`        | A plug with one outlet                                       |
| `kasa-power-strip` | A power strip, or a plug or wall outlet with several outlets |
| `kasa-outlet`      | One outlet of a strip. It depends on the strip               |
| `kasa-switch`      | A wall switch                                                |
| `kasa-dimmer`      | A wall dimmer                                                |

```yaml
kind: Resource
metadata:
  name: kasa-plug-<device ID>
  title: Coffee machine # the name in the Kasa app
  description: Kasa HS103
  annotations:
    kasa.beverts312.io/device-id: <device ID>
    kasa.beverts312.io/model: HS103
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:31'
spec:
  type: kasa-plug
  owner: group:default/home
```

Renaming a device or outlet in the Kasa app changes the title, and never the entity
ref. Entities don't have the address, or whether a device is on, so switching it
does not change them.

With `client-mac`, the Clients tab of a UniFi site shows the device as one that is in
the catalog. See [ubiquiti](../ubiquiti/README.md).

## When entities change

- A new or renamed device is noticed the next time the devices are asked, by default
  within 10 seconds.
- A device that is offline keeps its entity, also when the backend restarts.
- A device that is taken out of `kasa.hosts` loses its entity at the next start.
  **This waits until every device in `kasa.hosts` has answered at least once**: until
  then, an entity could be of one that hasn't. The log says which addresses that is
  about. If a device is gone for good, take its address out of `kasa.hosts`.
- When `kasa.hosts` is removed, the entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
