# smart-home-backend-module-protect

Connects the sensors, cameras, floodlights and recorders of UniFi Protect to the
[smart home plugin](../smart-home-backend/README.md), to see them on its page, entity pages and floor plans.

**This isn't an alarm.** Don't rely on it for leaks or break-ins.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-protect @beverts312/backstage-plugin-catalog-backend-module-protect
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-protect'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-protect'),
);
```

The second one has the [entities](../catalog-backend-module-protect/README.md). Then
[connect a console](../protect-node/README.md#connecting-a-console). Without `protect.consoles` in the config,
both do nothing.

## What to know

| Device     | Capabilities       | Permission to see it                               |
| ---------- | ------------------ | -------------------------------------------------- |
| Sensor     | `sensor`           | `smart-home.sensor.read`                           |
| Floodlight | `sensor`           | `smart-home.sensor.read`                           |
| Camera     | `sensor`, `camera` | The same for motion, else `smart-home.camera.read` |
| Recorder   |                    | `smart-home.camera.read`                           |

- **Changes show within a second or so**, as the console pushes them. How many pages are open makes no
  difference to it: everything but a snapshot is from memory.
- **What isn't known is left out**, and never shown as closed, dry or still. While the console's events are
  disconnected, that is also the motion of cameras.
- **While a console is offline**, its devices show as offline with their last readings, and those of other
  consoles go on. The page says that some devices can't be reached, and the recorder shows which console it is.
- **Motion** whose end never comes stops after 5 minutes.
- **Who may see cameras but not sensors** doesn't see motion at a camera, and isn't told that something changed
  there.
- Sensors also have their battery, whether they were tampered with, and if they are on a door, window or garage
  door. Protect says when there was tampering, and it isn't known when it forgets that.
- **A snapshot is taken by the camera when you ask**, and shared with others who ask within 5 seconds. It takes
  `smart-home.camera.view`. Some cameras of other vendors have none, and one that is offline says so.
- **There is no live video.**
- Nothing can be changed, so templates and AI agents can only get the state.
