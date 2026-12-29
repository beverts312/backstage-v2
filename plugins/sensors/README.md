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

## On floor plans

With the [places](../places/README.md) plugin, the Floor plan tab of a building or room
has a layer each for temperature, humidity, light and motion, for users who may see
readings. Its colors and values are live, also for rooms that nobody measured.

![The temperature layer on a floor plan, with the readings of a room](docs/plan.png)

- **A room** has the mean of its sensors, or motion if any of them detects it. Stale
  readings are left out.
- **A room with only stale readings** is gray and says so. **One without a sensor** for
  that measure has no color or value.
- **A color means the same on every floor and day.** Most of a scale is for what is
  usual indoors, so that rooms differ, and its ends are for outdoors. The legend says
  what the middle is.
- **Motion** is now, in the last 15 minutes, or not.

Selecting a room opens a panel that also has all four measures, and what each sensor
behind them says.

A floor makes one request for the readings of up to 200 sensors, and one more when
something changes. To open a plan with a layer, link to
`/catalog/default/place/<building>/plan?layer=sensors/temperature`.

## Development

Run `yarn start` in this directory and in
[`packages/dev-backend`](../../packages/dev-backend/README.md#fake-sensors), which has
fake sensors. Pick a user, and open `/catalog/default/resource/living-room-sensor` or
`/catalog/default/place/example-house/plan`.
