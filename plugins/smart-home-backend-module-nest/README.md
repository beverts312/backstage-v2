# smart-home-backend-module-nest

Connects the Nest thermostats of your Google account to the
[smart home plugin](../smart-home-backend/README.md), to see and control them on its page, entity pages and
floor plans, from templates and by AI agents.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-nest @beverts312/backstage-plugin-catalog-backend-module-nest
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-nest'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-nest'));
```

Then [connect your account](../nest-node/README.md#connecting-an-account). Without one, both modules do nothing.

## What to know

A thermostat is a `thermostat`, and a `sensor` for temperature and humidity.
[Each has its own permission](../smart-home-backend/README.md#permissions).

> **Who may see a thermostat also sees the temperature it measures**, with `smart-home.thermostat.read`.
> Taking away `smart-home.sensor.read` doesn't hide that.

- **`nest.limits` applies to everyone and everything**: the page, the API, templates and AI agents.
- **Quick clicks are one command.** The page sends a change a second after the last click, as Google allows
  five commands a minute for a thermostat, and ten for all of them.
- The temperature can't be set while it is off or in eco. One change can do all of it, such as
  turning eco off, choosing a mode and setting the temperature. That can take up to three commands. If
  a later one fails, the ones before it still count.
- After a new mode, it can take a few seconds until the thermostat reports the temperature that goes with it.
- **It costs no requests to Google to follow what thermostats measure.** With `nest.events`, a change shows
  within seconds. Without, when someone opens a page, or when the catalog looks for thermostats.
- **A thermostat reports the temperature sensor that is active**, which can be in another room, and doesn't
  say which. [Google's API has no separate sensors](../nest-node/docs/sensors.md).

## A template

[`thermostats-template.yaml`](../../packages/dev-backend/examples/thermostats-template.yaml) heats or cools
to a temperature, or turns on eco. Copy it to where your catalog reads templates from, and change its
`spec.owner`. [The action](../smart-home-backend/README.md#templates-and-ai-agents) is the same for every vendor.

## If something is wrong

The [guide to connect an account](../nest-node/README.md#configure-backstage) has a table of problems. "Too many
requests for Nest" is one of Google's limits, and says when to try again.
