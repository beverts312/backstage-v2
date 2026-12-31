# smart-home-common

The `Device` kind, and the state, changes and permissions of smart home devices,
whoever makes them. It also has the client for the API of
[smart-home-backend](../smart-home-backend/README.md).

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

## Readings

| Measure       | Value                                                                      |
| ------------- | -------------------------------------------------------------------------- |
| `temperature` | °C                                                                         |
| `humidity`    | Relative, from 0 to 100                                                    |
| `light`       | lux                                                                        |
| `motion`      | `detected`, whether there is any now, and `lastDetectedAt`, if it is known |
| `contact`     | `open`, for a door, window or such, and `lastChangedAt`, if it is known    |
| `leak`        | `detected`, whether there is one now, and `lastDetectedAt`, if it is known |

Each is optional and has its own `observedAt`: when it was last known to be right,
so when it was measured or later confirmed. `isStale` says whether that is too long ago.

`formatReading` writes a value with its unit, in °C or °F. For vendors that give
°F, there is `fahrenheitToCelsius`.

## Rooms

`summarizeRoom` says what the sensors in a room measure together, so that every
view agrees:

- **Temperature, humidity and light** are the mean.
- **Motion** is detected if any sensor detects it. `lastDetectedAt` is the latest.
- **Contact** is open if anything is. `openCount` says how many of `count` are.
- **A leak** is detected if any sensor detects it, as motion is.
- **Stale readings**, older than a limit you give, are left out. `count` and
  `staleCount` say how many there are of each.
- **A measure that no sensor has a reading of** is left out. So a room without
  sensors has an empty summary, and one with only stale readings doesn't.

If all readings of a measure are stale, its summary has only the counts. Show that as
unknown, and never as closed or dry.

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
