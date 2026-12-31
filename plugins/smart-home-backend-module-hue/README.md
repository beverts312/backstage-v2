# smart-home-backend-module-hue

Connects your Philips Hue bridges to the [smart home plugin](../smart-home-backend/README.md), to see and
control lights, plugs, rooms and zones on its page, entity pages and floor plans, from templates and by
AI agents.

## Installation

Set up the [smart home backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first.

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend-module-hue @beverts312/backstage-plugin-catalog-backend-module-hue
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-hue'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-hue'));
```

Then [connect a bridge](../hue-node/README.md#connecting-a-bridge). Without one, both modules do nothing.

## What can be controlled

| In the Hue app                | Has                                                             | Permission to control it    |
| ----------------------------- | --------------------------------------------------------------- | --------------------------- |
| A light                       | on and off, and what it supports of brightness, color and white | `smart-home.light.control`  |
| A room or zone                | the same, for all of its lights with one command                | `smart-home.light.control`  |
| A smart plug                  | on and off. One that can be dimmed is a light                   | `smart-home.switch.control` |
| A bridge, switch or sensor, … | only whether it can be reached                                  |                             |

- **A room or zone also switches the plugs in it**, so for that, the permission for lights is enough.
- A room or zone is on if any of its lights is, and has their average brightness. It has no color or
  temperature, as its lights may differ. Setting one applies to every light that supports it.
- Changes made elsewhere, such as in the Hue app or with a wall switch, show within seconds.

[Permissions](../smart-home-backend/README.md#permissions) has how to give them to someone.

## If something is wrong

| You see                                        | Because                                                                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| "Hue bridge '…' is offline"                    | It can't be reached, or refuses the key or certificate. The backend log says which. Those of other bridges keep working |
| "Some devices of Philips Hue can't be reached" | One of several bridges is offline                                                                                       |
| a light is offline                             | The bridge can't reach it, often as it has no power                                                                     |
