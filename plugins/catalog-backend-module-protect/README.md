# catalog-backend-module-protect

Adds the sensors, cameras, floodlights and recorders of UniFi Protect to the Backstage catalog.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-protect'),
);
```

Their state is from
[smart-home-backend-module-protect](../smart-home-backend-module-protect/README.md). It needs a console; see [protect-node](../protect-node/README.md#connecting-a-console). Without
`protect.consoles` in the config, it does nothing. The catalog needs
[catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md) to accept the entities.

## Configuration

Both are optional:

```yaml
protect:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to look for changes that the console didn't tell of. The default is every 30 minutes.
    schedule:
      frequency: { minutes: 30 }
      timeout: { minutes: 1 }
```

## Entities

Each is a [`Device`](../smart-home-common/README.md):

| Type         | Name                      | Capabilities       | Measures                       | Depends on                     |
| ------------ | ------------------------- | ------------------ | ------------------------------ | ------------------------------ |
| `recorder`   | `protect-recorder-<id>`   |                    |                                |                                |
| `sensor`     | `protect-sensor-<id>`     | `sensor`           | What it can, and has turned on | its recorder                   |
| `camera`     | `protect-camera-<id>`     | `sensor`, `camera` | `motion`                       | its recorder                   |
| `floodlight` | `protect-floodlight-<id>` | `sensor`           | `motion`                       | its recorder and paired camera |

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: protect-camera-0000000000000000000000c1
  title: Back yard camera # the name in Protect
  description: UniFi Protect camera
  annotations:
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:51'
spec:
  type: camera # also for a doorbell
  owner: group:default/home
  provider: protect
  deviceId: home/0000000000000000000000c1 # <console>/<Protect's ID>
  model: G5 Bullet
  capabilities: [sensor, camera]
  measures: [motion]
  dependsOn: [device:default/protect-recorder-0000000000000000000000a1]
```

- **Everyone who can read the catalog sees these**, so they have the name and MAC address of each device,
  but not what it measures, its battery, or whether it is online.
- `contact` is only for a sensor on a door, window or garage door, and `leak` for one that can detect
  leaks. A sensor that measures nothing that is supported, such as only smoke, is left out, and the log
  says so.
- A camera has no `vendor`, as it can be of another one, and Protect doesn't say which are.
- A floodlight isn't a `light`, as more people may see those.
- With the MAC address, the **Clients** tab of the [ubiquiti](../ubiquiti/README.md) plugin shows that a
  camera is in the catalog.

To put devices in rooms of the [places](../places/README.md) plugin, use
[the page of the smart home plugin](../smart-home/README.md#putting-devices-in-rooms), or list them in the
`contents` of the room, as `device:protect-camera-0000000000000000000000c1`. The annotation for that can't be
used, as the entities are generated.

## When entities change

- What is added, renamed or removed in Protect is updated within a few seconds. A new name changes the
  title, and never the entity ref.
- While a console is offline, or gives a list without its recorder, its entities stay as they are.
- When a console is removed from `protect.consoles`, its entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
