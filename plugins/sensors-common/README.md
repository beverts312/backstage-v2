# @beverts312/backstage-plugin-sensors-common

What the packages of the sensors plugin share: readings of temperature, humidity,
light and motion, whichever vendor a sensor is from.

To add a vendor, see [sensors-node](../sensors-node/README.md).

> [!NOTE]
> In progress. There is no backend or frontend yet, and this may change until
> the first vendor uses it.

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
  measures: [temperature, humidity, light, motion] # at least one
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
- **Stale readings**, older than a limit you give, are left out. `count` and
  `staleCount` say how many there are of each.
- **A measure that no sensor has a reading of** is left out. So a room without
  sensors has an empty summary, and one with only stale readings doesn't.

## Permission

`sensors.reading.read` is for seeing readings. Motion shows whether someone is
home, so only grant it to those who may know.
