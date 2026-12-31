# smart-home-backend-module-ring

Connects the doorbells and cameras of your Ring account to the [smart home plugin](../smart-home-backend/README.md), to see
them on its page, entity pages and floor plans.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-ring
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-ring'),
);
```

It needs [ring-backend](../ring-backend/README.md), which has the account, and
[catalog-backend-module-ring](../catalog-backend-module-ring/README.md), which has the entities.
[The Ring guide](../ring/README.md#getting-started) has all steps. Without an app in the config, it does nothing.

## What to know

A doorbell or camera is a `camera`, and a `sensor` for motion.
[Each has its own permission](../smart-home-backend/README.md#permissions).

> **Who may see sensors also sees that there was motion at a camera, and when**, with `smart-home.sensor.read`. They
> don't see presses of the doorbell, events, snapshots or video.

- **The snapshot is the last one that Ring has**, of the past day. The camera doesn't take one, so it can be hours old.
- **Live video** goes straight from Ring to the browser. Each session lasts about 30 seconds on battery and 60 on
  mains power, and the page starts the next one in time. [More about it](../ring/README.md#live-video).
- **Motion lasts for a minute**, as Ring only says when it starts. After a restart, nothing is known of a device until
  there is motion at it.
- The last event comes from Ring's webhook at once. Ring is asked for it at most every 5 minutes for each device
  that someone looks at, and for the list of devices at most every 30 seconds, or after an event.
- Older events, exports and the account are on [`/ring`](../ring/README.md).
- There is nothing to control, so templates and AI agents can only get the state.
