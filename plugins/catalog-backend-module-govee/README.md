# catalog-backend-module-govee

Adds the lights of your Govee account to the Backstage catalog.

## Installation

The catalog needs [catalog-backend-module-smart-home](../catalog-backend-module-smart-home/README.md)
for `Device` entities. Install this together with
[smart-home-backend-module-govee](../smart-home-backend-module-govee/README.md#installation), which
connects the lights.

Without an account, the module does nothing.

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

Each light is a [`Device`](../smart-home-common/README.md):

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: govee-light-aabbccddeeff0011 # from the device ID
  title: TV backlight # from the Govee Home app
  description: Govee H6199
  annotations:
    smart-home.beverts312.io/bluetooth-mac: CC:DD:EE:FF:00:11
spec:
  type: light
  owner: group:default/home
  provider: govee
  deviceId: AA:BB:CC:DD:EE:FF:00:11
  vendor: Govee
  model: H6199
  capabilities: [light]
```

The Bluetooth address is the last six bytes of the device ID. Govee doesn't document that, so it may
not hold for every model. The Wi-Fi address, which your router shows, is another one that Govee
doesn't tell.

Renaming a light in the app changes the title, and never the entity ref.
Entities don't say whether a light is on, so using lights does not change them.

To put lights in rooms of the [places](../places/README.md) plugin, use
[the page of the smart home plugin](../smart-home/README.md#putting-devices-in-rooms), or list them in the
`contents` of the room, as `device:govee-light-aabbccddeeff0011`. The annotation for that can't be used,
as the entities are generated. Govee doesn't tell in which room a light is, so there are no suggestions.

## When entities change

- Govee does not tell when a light is added, renamed or removed. That is noticed
  at startup, on the schedule, or when another plugin asks for the lights.
- While Govee can't be reached, or lists no lights at all, the entities stay as
  they are.
- When `govee.apiKey` is removed from the config, the entities are removed too,
  unless `catalog.orphanProviderStrategy` is `keep`.
