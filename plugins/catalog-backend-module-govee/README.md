# catalog-backend-module-govee

Adds the lights of your Govee account to the Backstage catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-govee'),
);
```

[govee-node](../govee-node/README.md#connecting-an-account) explains how to
connect an account. Without one, the module does nothing.

## Configuration

Both are optional:

```yaml
govee:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to look for changes. The default is every 30 minutes.
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 1 }
```

## Entities

Each light is a `Resource` of type `govee-light`:

```yaml
kind: Resource
metadata:
  name: govee-light-aabbccddeeff0011 # from the device ID
  title: TV backlight # from the Govee Home app
  description: Govee H6199
  annotations:
    govee.beverts312.io/device-id: AA:BB:CC:DD:EE:FF:00:11
    govee.beverts312.io/model: H6199
spec:
  type: govee-light
  owner: group:default/home
```

Renaming a light in the app changes the title, and never the entity ref.
Entities don't say whether a light is on, so using lights does not change them.

To put a light in a room of the [places](../places/README.md) plugin, choose the room
[on the page of the light](../places/README.md#putting-a-device-in-a-room), or list it in
the `contents` of the room. The annotation for that can't be used, as the
entities are generated.

## When entities change

- Govee does not tell when a light is added, renamed or removed. That is noticed
  at startup, on the schedule, or when another plugin asks for the lights.
- While Govee can't be reached, or lists no lights at all, the entities stay as
  they are.
- When `govee.apiKey` is removed from the config, the entities are removed too,
  unless `catalog.orphanProviderStrategy` is `keep`.
