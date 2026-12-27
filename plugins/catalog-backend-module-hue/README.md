# catalog-backend-module-hue

Adds what is on your Philips Hue bridges to the Backstage catalog: the bridge,
lights, accessories, rooms and zones.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-hue'));
```

[hue-node](../hue-node/README.md#connecting-a-bridge) explains how to connect a
bridge. Without one, the module does nothing. To control the lights on their
entity pages, add the [hue](../hue/README.md) plugin.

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

All of them are of kind `Resource`:

| `spec.type`            | What it is                                      | Name                  | Depends on |
| ---------------------- | ----------------------------------------------- | --------------------- | ---------- |
| `hue-bridge`           | The bridge                                      | `hue-bridge-<bridge>` |            |
| `hue-light`            | Anything that can be switched, also smart plugs | `hue-light-<id>`      | its bridge |
| `hue-accessory`        | Any other device, such as a switch or sensor    | `hue-accessory-<id>`  | its bridge |
| `hue-room`, `hue-zone` | A room or zone                                  | `hue-room-<id>`, …    | its lights |

`<bridge>` is its name in `hue.bridges`, and `<id>` the last part of the Hue ID.
The title is the name in the Hue app. Renaming something there changes the
title, and never the entity ref.

Entities don't say whether a light is on. That is live, from the
[hue-backend](../hue-backend/README.md) API.

## When entities change

- What is added, renamed, moved or removed in the Hue app is updated within a
  few seconds.
- While a bridge is offline, its entities stay as they are.
- When a bridge is removed from the config, its entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
