# @beverts312/backstage-plugin-sensors

Live readings of temperature, humidity, light and motion in Backstage. Built on the
new frontend system.

![The card with the readings of a sensor on its entity page](docs/card.png)

> [!NOTE]
> In progress. No vendor is supported yet. To add one, see
> [sensors-node](../sensors-node/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-sensors
```

Apps that use package discovery (`app.packages: all`) pick it up automatically. It
needs the [sensors backend](../sensors-backend/README.md), whose README also says how to
choose who may see readings.

For live updates, install `@backstage/plugin-signals` and its backend too. Without
them, readings are refreshed every 30 seconds.

```yaml
sensors:
  temperatureUnit: fahrenheit # or celsius, the default
```

## The card

It is on the entity page of anything with the `sensors.beverts312.io/id` annotation, so
also a thermostat or a camera, and shows what is in its `spec.measures`:

- **Each reading has its own time**, as sensors on batteries report them separately.
- **"Stale"** means that a reading is older than the backend's `sensors.staleAfter`, so
  no longer says how the room is now.
- **If the sensor can't be reached**, it says so and shows the last readings.
- **Without permission**, it says that you are not allowed to see readings.

The room that a sensor is in is on the "Located in" card of the
[places](../places/README.md) plugin.

## Development

Run `yarn start` in this directory and in
[`packages/dev-backend`](../../packages/dev-backend/README.md#fake-sensors), which has
fake sensors. Pick a user, and open `/catalog/default/resource/living-room-sensor`.
