# sensors-backend-module-ring

Shows motion at your Ring doorbells and cameras in the [sensors plugin](../sensors/README.md):
on their pages in the catalog, and in the rooms they are in on the
[floor plan](../sensors/README.md#on-floor-plans).

**This isn't an alarm.** Ring's events can come late or not at all.

## Installation

It needs the [sensors plugin](../sensors/README.md#installation), and
[ring-backend](../ring-backend/README.md) with a [linked account](../ring/README.md#getting-started).
Without Ring in the config, it does nothing. The devices come from
[catalog-backend-module-ring](../catalog-backend-module-ring/README.md).

```sh
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-sensors-backend-module-ring
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-sensors-backend-module-ring'));
```

Then [choose the room](../places/README.md#putting-a-device-in-a-room) on the page of each device,
or list it in the `contents` of its room. There is nothing else to configure.

## Who sees it

**Motion shows whether someone is home.** Here, those with `sensors.reading.read` see it, which in this
repository are the members of `sensors.readers` and `sensors.admins`. They don't need the permission
to see cameras, so **`smartHome.access.camera` doesn't limit this**. They see that there was motion and when, but not
what moved, and no event, recording or snapshot.

## What to know about the readings

- **Motion lasts for a minute.** Ring only says when it starts. More motion makes it longer. After that,
  the device has no motion, with the time of the last.
- **After a restart, a device has no reading** until there is motion at it. It isn't said to be still.
- **If Ring's events stop coming in**, readings become stale after `sensors.staleAfter`, which is 2 hours by
  default. As any event of the account shows that they do come in, this also happens if nothing at all
  happens for that long.
- **A device that is offline** is shown as unreachable, with its last motion. While Ring can't be used, or no
  account is linked, all are. Other vendors' sensors aren't affected.
- **A press of a doorbell isn't motion.** Ring tells of motion separately.
- It asks Ring for the devices every 5 minutes. Motion itself costs no requests.
