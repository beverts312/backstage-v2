# catalog-backend-module-ring

Adds the doorbells and cameras of your Ring account to the Backstage catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-ring'));
```

It needs [ring-backend](../ring-backend/README.md), and a linked account; see
[ring](../ring/README.md#getting-started). Without an app in the config, it does nothing.

## Configuration

Both are optional:

```yaml
ring:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to look for changes. The default is every 10 minutes.
    schedule:
      frequency: { minutes: 10 }
      timeout: { minutes: 1 }
```

## Entities

Each doorbell or camera is a [`Device`](../smart-home-common/README.md):

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: ring-doorbell-3f9a1c22b7e0 # with a hash of the device ID
  title: Front door # the name in the Ring app
  description: Ring doorbell
  annotations:
    sensors.beverts312.io/id: ring/<Ring's device ID>
spec:
  type: doorbell # or camera
  owner: group:default/home
  provider: ring
  deviceId: <Ring's device ID>
  vendor: Ring
  capabilities: [sensor, camera]
  measures: [motion]
```

The annotation is for [sensors-backend-module-ring](../sensors-backend-module-ring/README.md), which shows motion.
The catalog needs [catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md) to accept them.

**Everyone who can read the catalog sees these**, so they have the name of each device, but not
whether it is online, what happened, or where it is. Those need the permissions of
the [smart home plugin](../smart-home-backend/README.md#permissions).

Renaming a device in the Ring app changes the title, and never the entity ref.

To put a device in a room of the [places](../places/README.md) plugin, use **Set** on its page,
which needs [places-backend](../places-backend/README.md), or list it in the `contents` of the room.
The annotation for that can't be used, as the entities are generated.

There are no entities for chimes, alarms and other devices without a camera, for devices that you
didn't share with the app, or for those with end-to-end encryption, which Ring leaves out.

## When entities change

- When an account is linked, and when Ring says that a device was added or removed. Ring doesn't
  always say the latter, and never that one was renamed, so that can take until the next time on the
  schedule.
- While Ring can't be reached, the link has expired, **no account is linked**, or Ring lists no
  devices at all, the entities stay as they are. Linking another account replaces them.
- When Ring is removed from the config, the entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
