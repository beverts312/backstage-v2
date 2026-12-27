# @beverts312/backstage-plugin-hue

Controls for Philips Hue lights in Backstage. Built on the new frontend system.

![The controls of a light on its entity page](docs/controls.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-hue
yarn --cwd packages/backend add @beverts312/backstage-plugin-hue-backend
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically. Then
[install the backend](../hue-backend/README.md#installation) and
[connect a bridge](../hue-node/README.md#connecting-a-bridge).

For live updates, install `@backstage/plugin-signals` and its backend too.
Without them, the state is refreshed every 30 seconds.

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

The card is shown for `Resource` entities with one of these types and both
annotations:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: desk-lamp
  title: Desk lamp
  annotations:
    # The name of the bridge in hue.bridges
    hue.beverts312.io/bridge: home
    # The Hue ID of the device, room or zone
    hue.beverts312.io/resource-id: 3f4ac4e9-d67a-4dbd-8a16-5ea7e373f281
spec:
  type: hue-light # or hue-room, hue-zone
  owner: group:default/home
```

To find the IDs, see `GET /resources` in the
[hue-backend API](../hue-backend/README.md#api).

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
and in this package. No bridge is needed: the dev backend has a fake one.
