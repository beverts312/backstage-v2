# @beverts312/backstage-plugin-hue

Controls for Philips Hue lights in Backstage. Built on the new frontend system.

![The controls of a light on its entity page](docs/controls.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-hue
yarn --cwd packages/backend add @beverts312/backstage-plugin-hue-backend @beverts312/backstage-plugin-catalog-backend-module-hue
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically. Then
[install the backend](../hue-backend/README.md#installation) and the
[catalog module](../catalog-backend-module-hue/README.md#installation), and
[connect a bridge](../hue-node/README.md#connecting-a-bridge).

For live updates, install `@backstage/plugin-signals` and its backend too.
Without them, the state is refreshed every 30 seconds.

## Lights page

`/hue` has all lights by room, then those in no room, and the zones. Each room
and zone has a control for all of its lights. The filter finds lights, rooms and
zones by name, and names link to the entities.

![The lights page](docs/page.png)

It is in the sidebar as Lights, for everyone who is signed in. To leave it out,
or change its path or title:

```yaml
app:
  extensions:
    - page:hue: false
```

## Controls card

`entity-card:hue/controls` is on the entity page of lights, rooms and zones. It
has what the light supports of on and off, brightness, white temperature and
color.

- Changes show at once. If one fails, it is undone and the card says why.
- Changes made elsewhere, such as in the Hue app, show up by themselves.
- Users without `hue.state.control` see the state, but can't change it.
- The state of a room or zone has no color or temperature, since its lights may
  differ. Setting one applies to every light that supports it.

| A room, for a user who may only look          | A light without power                                    |
| --------------------------------------------- | -------------------------------------------------------- |
| ![Disabled controls](docs/room-read-only.png) | ![A light that is not reachable](docs/not-reachable.png) |

`<HueControls target={{ bridge, resourceId }} />` has the same controls, to use
on your own pages.

## Entities

The card is on the entities that
[catalog-backend-module-hue](../catalog-backend-module-hue/README.md) provides.
You can also write your own: `Resource` entities of type `hue-light`,
`hue-room` or `hue-zone`, with the annotations `hue.beverts312.io/bridge`, the
name of the bridge in `hue.bridges`, and `hue.beverts312.io/resource-id`, the
Hue ID.

## Templates and AI agents

Software templates and MCP clients can see and change lights too. See
[hue-backend](../hue-backend/README.md#templates-and-ai-agents).

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
and in this package. No bridge is needed: the dev backend has a fake one.
