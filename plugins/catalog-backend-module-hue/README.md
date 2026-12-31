# catalog-backend-module-hue

Adds what is on your Philips Hue bridges to the Backstage catalog: the bridge,
lights, plugs, accessories, rooms and zones.

## Installation

The catalog needs [catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md)
for `Device` entities. Install this together with
[smart-home-backend-module-hue](../smart-home-backend-module-hue/README.md#installation), which
connects them.

Without a bridge, the module does nothing.

## Configuration

Both are optional:

```yaml
hue:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to compare everything. The default is every 30 minutes.
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 1 }
```

## Entities

All of them are a [`Device`](../smart-home-common/README.md):

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: hue-light-1a2b3c4d5e6f # from the Hue ID
  title: Desk lamp # from the Hue app
  description: Hue color lamp (LCA001)
spec:
  type: light
  owner: group:default/home
  provider: hue
  deviceId: home/00000000-0000-4000-8000-1a2b3c4d5e6f # the bridge, and the Hue ID
  vendor: Philips Hue
  model: LCA001
  capabilities: [light]
  dependsOn: [device:default/hue-bridge-home]
```

| `spec.type`   | What it is                                             | Name                             | Capabilities | Depends on |
| ------------- | ------------------------------------------------------ | -------------------------------- | ------------ | ---------- |
| `bridge`      | The bridge                                             | `hue-bridge-<bridge>`            |              |            |
| `light`       | A light                                                | `hue-light-<id>`                 | `light`      | its bridge |
| `plug`        | A smart plug that can't be dimmed                      | `hue-light-<id>`                 | `switch`     | its bridge |
| `accessory`   | Any other device, such as a wall switch                | `hue-accessory-<id>`             |              | its bridge |
| `light-group` | A room or zone. Without lights, it can't be controlled | `hue-room-<id>`, `hue-zone-<id>` | `light`      | its lights |

`<bridge>` is its name in `hue.bridges`, and `<id>` the last part of the Hue ID.
Renaming something in the Hue app changes the title, and never the entity ref.
Entities don't say whether a light is on, so using lights does not change them.

To put devices in rooms of the [places](../places/README.md) plugin, use
[the page of the smart home plugin](../smart-home/README.md#putting-devices-in-rooms). It suggests the one
with the name of the room in the Hue app. You can also list them in the `contents` of the room, as
`device:hue-light-1a2b3c4d5e6f`. The annotation for that can't be used, as the entities are generated.

## When entities change

- What is added, renamed, moved or removed in the Hue app is updated within a
  few seconds.
- While a bridge is offline, its entities stay as they are.
- When a bridge is removed from the config, its entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
