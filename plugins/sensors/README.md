# @beverts312/backstage-plugin-sensors

Live readings of temperature, humidity, light, motion, doors and water leaks in Backstage. Built on the
new frontend system.

![The card with the readings of a sensor on its entity page](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/sensors/docs/card.png)

> [!NOTE]
> So far, the vendors are [Nest](../sensors-backend-module-nest/README.md), for its
> thermostats, and [Ring](../sensors-backend-module-ring/README.md), for motion at doorbells and
> cameras. [sensors-node](../sensors-node/README.md#adding-a-vendor) has a
> guide to adding yours.

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-sensors
```

Apps that use package discovery (`app.packages: all`) pick it up automatically. It
needs the [sensors backend](../sensors-backend/README.md#installation), and a backend module
for your vendor.

For live updates, install `@backstage/plugin-signals` and its backend too. Without
them, readings are refreshed every 30 seconds.

```yaml
sensors:
  temperatureUnit: fahrenheit # or celsius, the default
```

## Who may see readings

Motion shows whether someone is home, and light can too. So think of
who can sign in to your Backstage before you let them see readings.

| Who                                    | Names of sensors, and where they are | Readings                            |
| -------------------------------------- | ------------------------------------ | ----------------------------------- |
| Users with `sensors.reading.read`      | Yes                                  | Yes                                 |
| Everyone else who can read the catalog | Yes                                  | No, and no layers on the floor plan |

- **Your permission policy decides who has `sensors.reading.read`.** Backstage's default
  one lets everyone who is signed in. The
  [backend's README](../sensors-backend/README.md#permissions) has more on this.
- **`sensors.readers` and `sensors.admins`** are the users and groups who get live
  updates. In this repository, they also decide who has the permission, so
  nobody does until you add them:

  ```yaml
  sensors:
    readers: [group:default/family]
  ```

- **To hide one measure from everyone**, such as motion, leave it out of the entity's
  `spec.measures`.

## Putting a sensor in a room

A vendor's module makes an entity for each sensor. You can also
[write one by hand](../sensors-common/README.md#entities), such as for a device that has
other entities, but its readings still come from a vendor's module.

A sensor is in a room in the same two ways as anything else:

```yaml
# In the room, which also puts it on the plan
contents:
  - ref: resource:default/office-sensor
    position: { x: 10, y: 2, z: 5 } # z is how high it is, for 3D
---
# Or in the sensor, if you can edit it
metadata:
  annotations:
    places.beverts312.io/located-in: example-house-office
```

It counts for the room either way. A yard works as a room does. A sensor that is in a
building but in no room shows its own reading, and counts for no room. See
[places](../places/README.md#your-first-building) for adding a building.

## The card

It is on the entity page of anything with the `sensors.beverts312.io/id` annotation, so
also a thermostat or a camera, and shows what is in its `spec.measures`:

- **Each reading has its own time**, as sensors on batteries report them separately.
- **"Stale"** means that a reading is older than the backend's `sensors.staleAfter`, so
  no longer says how the room is now.
- **If the sensor can't be reached**, it says so and shows the last readings.
- **Doors and windows** are open or closed, and since when. **This isn't an alarm:** don't
  rely on it to notice a water leak.
- **Without permission**, it says that you are not allowed to see readings.

The room that a sensor is in is on the "Located in" card of the
[places](../places/README.md) plugin.

## On floor plans

With the [places](../places/README.md) plugin, the Floor plan tab of a building or room
has a layer each for temperature, humidity, light and motion, for users who may see
readings. Its colors and values are live, also for rooms that nobody measured.
Doors and leaks are only on the card for now.

![The temperature layer on a floor plan, with the readings of a room](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/sensors/docs/plan.png)

Clicking a sensor on the plan opens an overlay with all its readings.

The layers are the same in 3D, and with **All floors** they show on every floor at once.
[What is known of a floor](../places/README.md#3d) decides whether it is in 3D, 2D or
tiles, and each has the same readings.

![The temperatures of a house and its back yard in 3D](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/sensors/docs/plan-3d.png)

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

The e2e tests go through the floor plans with these sensors, and also run in CI. To run
only them, from the root directory:

```sh
E2E_ONLY=sensors yarn test:e2e --project=@beverts312/backstage-plugin-sensors
```
