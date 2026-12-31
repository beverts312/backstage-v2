# catalog-backend-module-nest

Adds the thermostats of your Nest account to the Backstage catalog.

## Installation

The catalog needs [catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md)
for `Device` entities. Install this together with
[smart-home-backend-module-nest](../smart-home-backend-module-nest/README.md#installation), which
connects them.

Without an account, the module does nothing.

## Configuration

Both are optional:

```yaml
nest:
  catalog:
    # Who owns the entities. The default is `unknown`.
    owner: group:default/home
    # How often to look for changes. The default is every 10 minutes.
    schedule:
      frequency: { minutes: 10 }
      timeout: { minutes: 1 }
```

## Entities

Each thermostat is a [`Device`](../smart-home-common/README.md):

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: nest-thermostat-3f9a1c22b7e0 # a hash of the device ID
  title: Hallway # the name in the app, or else its room
  description: Nest thermostat
  annotations:
    sensors.beverts312.io/id: nest/<Google's device ID>
spec:
  type: thermostat
  owner: group:default/home
  provider: nest
  deviceId: <Google's device ID>
  vendor: Nest
  capabilities: [thermostat, sensor]
  measures: [temperature, humidity]
```

The annotation is for the [sensors plugin](../sensors-backend-module-nest/README.md), which shows what
a thermostat measures in its room. Without that plugin, it does nothing.

Renaming a thermostat in the app changes the title, and never the entity ref.
Entities don't have the temperature or anything else that a thermostat reports, so
using it does not change them.

To put thermostats in rooms of the [places](../places/README.md) plugin, use
[the page of the smart home plugin](../smart-home/README.md#putting-devices-in-rooms). It suggests the one
with the name of the room in the app. You can also list them in the `contents` of the room, as
`device:nest-thermostat-3f9a1c22b7e0`. The annotation for that can't be used, as the entities are generated.

Nest Temperature Sensors have no entities, as Google's official API does not give
them. See [the decision](../nest-node/docs/sensors.md).

## When entities change

- With `nest.events`, a thermostat that is added, renamed, moved or removed is noticed
  when Google tells about it. Without, that is at startup, on the schedule, or when
  another plugin asks for the thermostats.
- While Nest can't be reached, or lists no thermostats at all, the entities stay as
  they are.
- When the account is removed from the config, the entities are removed too, unless
  `catalog.orphanProviderStrategy` is `keep`.
