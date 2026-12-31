# sensors-backend-module-nest

Shows what your Nest thermostats measure in the [sensors plugin](../sensors/README.md):
temperature and humidity, on their pages in the catalog and in the rooms they are in on
the [floor plan](../sensors/README.md#on-floor-plans).

## Installation

It needs the [sensors plugin](../sensors/README.md#installation), and the Nest account
that [nest-node](../nest-node/README.md#connecting-an-account) connects. Without an
account, it does nothing. The thermostats come from
[catalog-backend-module-nest](../catalog-backend-module-nest/README.md).

```sh
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-sensors-backend-module-nest
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-sensors-backend-module-nest'));
```

Then [choose the room](../places/README.md#putting-a-device-in-a-room) on the page of each
thermostat, or list it in the `contents` of its room, as with
[any generated entity](../sensors/README.md#putting-a-sensor-in-a-room). There is nothing
else to configure.

## Who sees it

The same temperatures can be seen in two places, with a permission for each:

| Where                             | Permission                   | Who has it in this repository                     |
| --------------------------------- | ---------------------------- | ------------------------------------------------- |
| The smart home plugin             | `smart-home.thermostat.read` | Everyone who is signed in                         |
| The sensors plugin and its layers | `sensors.reading.read`       | Members of `sensors.readers` and `sensors.admins` |

So taking someone out of `sensors.readers` doesn't hide the temperature of a thermostat
from them. Change your permission policy for `smart-home.thermostat.read` if it should.

## What to know about the readings

- **A thermostat reports the temperature sensor that is active**, and doesn't say which
  that is. With a Nest Temperature Sensor in another room, the room of the thermostat
  shows the temperature of that other room. Google's API
  [doesn't have those sensors](../nest-node/docs/sensors.md).
- **It costs no requests to Google.** Readings are what is known already.
  With `nest.events`, a change shows within seconds. Without, it shows when someone
  opens a page with thermostats, or when the catalog looks for thermostats, every 10
  minutes by default. Only if nobody asks for an hour, or the last reading failed, does
  this module ask.
- **A thermostat that stays the same doesn't become stale** while it is online, as its
  readings are confirmed.
- **One that is offline** is shown as unreachable, with its last readings. If it was
  offline ever since the backend started, it has none, as Google doesn't say from when
  they are.
- **If the account can't be used**, all thermostats are unreachable. Other vendors'
  sensors aren't affected.
