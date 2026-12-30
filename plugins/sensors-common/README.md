# @beverts312/backstage-plugin-sensors-common

What the packages of the sensors plugin share: readings of temperature, humidity,
light and motion, whether doors and windows are open, and water leaks, whichever
vendor a sensor is from.

To add a vendor, see [sensors-node](../sensors-node/README.md#adding-a-vendor).

## Entities

A sensor is a `Resource` with `spec.type: sensor`. Vendors' catalog modules make
them, and you can write one by hand:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: office-sensor
  title: Office sensor
  annotations:
    sensors.beverts312.io/id: acme/1234 # <provider>/<the provider's ID>
spec:
  type: sensor
  owner: group:default/home
  measures: [temperature, humidity, light, motion] # at least one, also contact and leak
```

The annotation is what makes it readable. A device that is mainly something else,
such as a thermostat or a camera, keeps its own `spec.type` and has the same
annotation and `measures`.

To say which room it is in, see [places](../places/README.md#putting-things-in-it).

- `isSensor` says whether an entity of any kind or type has the annotation.
- `getSensorId` and `getMeasures` read it. They throw an error that names the
  field if it is malformed.
- `stringifySensorId` writes the annotation.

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
so when it was measured or later confirmed. A `SensorState` has the readings, and
whether the sensor is `reachable`.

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

## Permission

`sensors.reading.read` is for seeing readings. Motion and open doors show whether
someone is home, so only grant it to those who may know.
