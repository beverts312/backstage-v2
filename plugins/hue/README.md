# @beverts312/backstage-plugin-hue

Controls for Philips Hue lights in Backstage. Built on the new frontend system.

![The controls of a light on its entity page](docs/controls.png)

## Getting started

From a bridge that Backstage doesn't know yet to a template that sets its
lights.

### 1. Install the plugins

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-hue
yarn --cwd packages/backend add @beverts312/backstage-plugin-hue-backend @beverts312/backstage-plugin-catalog-backend-module-hue
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-hue-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-hue'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically.

For live updates, install `@backstage/plugin-signals` and its backend too.
Without them, the state is refreshed every 30 seconds.

The app in this repository has all of this.

### 2. Connect the bridge

Follow [Connecting a bridge](../hue-node/README.md#connecting-a-bridge) to get
the bridge's certificate and an application key, then add it to the config:

```yaml
hue:
  bridges:
    - name: home
      host: ${HUE_BRIDGE_HOST}
      bridgeId: ${HUE_BRIDGE_ID}
      certificate:
        $file: ./hue-bridge.pem
      applicationKey: ${HUE_APPLICATION_KEY}
  # Who may control the lights. Nobody, until you say so.
  admins:
    - group:default/home
  # Who owns the entities.
  catalog:
    owner: group:default/home
```

`hue.admins` is read by this repository's permission policy. With another
policy, [decide there](../hue-backend/README.md#permissions) who gets
`hue.state.control`.

Restart the backend. The lights are at `/hue`, and in the catalog as resources.
If the page says that the bridge is offline, the backend log has the reason.

### 3. Add a template

Copy an example to where your catalog reads templates from, and change its
`spec.owner`:

- [`hue-template.yaml`](../../packages/dev-backend/examples/hue-template.yaml)
  sets lights, rooms or zones.
- [`hue-signal-template.yaml`](../../packages/dev-backend/examples/hue-signal-template.yaml)
  turns a light green when a template is done, or red when it fails. Its last
  two steps can go at the end of any template.

The actions they use need `hue` in
[`backend.actions.pluginSources`](../hue-backend/README.md#templates-and-ai-agents).

### 4. Run it

Open **Create**, choose **Set Hue lights**, pick a room and run it. You have to
be in `hue.admins`: templates run as the user who starts them. For anyone else
the step fails with `403 Forbidden`, and so does the template. Keep that in mind
before you add a light to a template that others use.

## Lights page

`/hue` has all lights by room, then those in no room, and the zones. Each room
and zone has a control for all of its lights. The filter finds lights, rooms and
zones by name, and names link to the entities.

![The lights page](docs/page.png)

It is in the sidebar as Hue lights, for everyone who is signed in. With the
[lights](../lights/README.md) plugin, the same lights are also on its page
(`devices:hue`), `/devices`. To leave this page out, or change its path or
title:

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

## On floor plans

With the [places](../places/README.md) plugin, clicking a light on a floor plan opens an overlay with the same controls.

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

The e2e tests also run in CI. To run only them, from the root directory:

```sh
E2E_ONLY=hue yarn test:e2e --project=@beverts312/backstage-plugin-hue
```
