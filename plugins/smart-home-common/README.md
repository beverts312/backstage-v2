# smart-home-common

The `Device` kind, and the state, changes and permissions of smart home devices,
whoever makes them. The plugins that use it are being built in
[#561](https://github.com/beverts312/backstage-v2/issues/561).

## The Device kind

```yaml
apiVersion: smart-home.beverts312.io/v1alpha1
kind: Device
metadata:
  name: ring-doorbell-3f9a1c22b7e0
  title: Front door
spec:
  type: doorbell
  owner: group:default/home
  provider: ring
  deviceId: <Ring's ID>
  vendor: Ring
  capabilities: [camera, sensor]
  measures: [motion]
```

| Field             |                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `type`            | What to call it, one of `DEVICE_TYPES`. It doesn't say what it can do                                       |
| `owner`, `system` | Entity refs. `system` is optional                                                                           |
| `provider`        | The ID of the provider that connects to it: up to 24 lowercase letters, digits and dashes                   |
| `deviceId`        | The provider's own ID. Quote one with only digits                                                           |
| `vendor`, `model` | Optional                                                                                                    |
| `capabilities`    | Any of `light`, `switch`, `thermostat`, `sensor` and `camera`. Empty for a device without, such as a bridge |
| `measures`        | What it measures. Required with the capability `sensor`, and only then                                      |
| `dependsOn`       | Optional entity refs. Without a kind, they are of devices                                                   |
| `protected`       | Optional. What must never be switched: `true` for all of it, or outlet numbers such as `[3]`                |

An entity says what a device is, and never its state. `getDeviceSpec` validates it.
Its errors name the field, and a field that isn't known is an error too.

## State and changes

- **`DeviceDescription`**: what a device is and can do, according to its vendor.
- **`DeviceState`**: a part for each capability. One that isn't there isn't known, or
  the user may not see it.
- **`DeviceChange`**: a change to one capability, such as
  `{ light: { brightness: 40 } }`.
- **`normalizeDeviceChange`** checks a change, **`queueDeviceChange`** adds one to
  those that wait to be sent, and **`applyDeviceChange`** gives the state it leads to.

A light shows either a color or white of some temperature, so a change can't set
both. Setting anything but `on` turns it on, and turning it off ignores the rest.

## Permissions

By capability, and for the devices of every vendor:

| Permission                                                                               | To                                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `smart-home.light.read`, `smart-home.switch.read`, `smart-home.thermostat.read`          | see their state                                  |
| `smart-home.light.control`, `smart-home.switch.control`, `smart-home.thermostat.control` | change it                                        |
| `smart-home.sensor.read`                                                                 | see what sensors measure                         |
| `smart-home.camera.read`                                                                 | see whether cameras are online, and their events |
| `smart-home.camera.view`                                                                 | see snapshots and live video                     |

> **Sensors and cameras show when someone is home.** Backstage's default policy lets
> everyone who is signed in see them, so your policy needs a rule for these.
