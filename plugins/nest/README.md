# @beverts312/backstage-plugin-nest

Controls for Nest thermostats in Backstage. Built on the new frontend system.

![The card of a thermostat on its entity page](docs/controls.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-nest
yarn --cwd packages/backend add @beverts312/backstage-plugin-nest-backend @beverts312/backstage-plugin-catalog-backend-module-nest
```

Apps that use package discovery (`app.packages: all`) pick up the frontend plugin
automatically. Set up [nest-backend](../nest-backend/README.md) and
[catalog-backend-module-nest](../catalog-backend-module-nest/README.md), and connect
an account as [nest-node](../nest-node/README.md) explains.

For live updates, install `@backstage/plugin-signals` and its backend too. Without
them, the state is refreshed every 30 seconds.

## The page

![All thermostats on one page](docs/page.png)

`/nest` has all thermostats with the same readings and controls, a filter by name or
room, and links to their entities. To leave it out, add `page:nest: false` to
`app.extensions` in the app config.

Leaving it open costs nothing at Google when `nest.events` is set up: open pages share
what the backend knows. Without events, the backend reads the thermostats again at most
every 30 seconds while a page is open, however many there are.

## The card

`entity-card:nest/controls` is on the entity page of every Nest thermostat. It shows
the temperature, the humidity and whether it heats or cools now, and sets the target,
the mode and eco.

- Temperatures are in the unit that the thermostat shows. A click is one degree
  Fahrenheit, or half a degree Celsius, and stops at `nest.limits`.
- **A change is sent a second after the last click**, as Google allows five commands a
  minute. If it fails, the card says why and goes back.
- The target can't be set while the thermostat is off or in eco. The card says so.
- After a new mode, it can take a few seconds until the thermostat reports the
  temperature that goes with it.
- Users without `nest.state.control` only see it.

To use the same controls elsewhere, there is `NestControls`, which takes a `deviceId`.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-nest-account),
which has a fake account, and `yarn start` here. Then open `/nest`, or
`/catalog/default/resource/nest-thermostat-e28aca15ff7e`.
