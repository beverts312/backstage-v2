# @beverts312/backstage-plugin-govee

Controls for Govee lights in Backstage. Built on the new frontend system.

![The controls of a light on its entity page](docs/controls.png)

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-govee
yarn --cwd packages/backend add @beverts312/backstage-plugin-govee-backend @beverts312/backstage-plugin-catalog-backend-module-govee
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-govee-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-govee'),
);
```

Apps that use package discovery (`app.packages: all`) pick up the frontend
plugin automatically.

For live updates, install `@backstage/plugin-signals` and its backend too.
Without them, the state is refreshed every 30 seconds.

Then follow [Connecting an account](../govee-node/README.md#connecting-an-account),
and decide [who may control the lights](../govee-backend/README.md#permissions).

## What it adds

**Lights page** (`page:govee`) is at `/govee`, and in the sidebar as Govee
lights. It has all lights with their controls, a filter, and links to their
entities.

![The lights page](docs/page.png)

Leaving it open does not use up Govee's daily limit: every page shares
[what the backend knows](../govee-node/README.md#request-limits). To leave the
page out, or change its path or title:

```yaml
app:
  extensions:
    - page:govee: false
```

**Controls** (`entity-card:govee/controls`) is a card on the entity page of
`govee-light` resources. It has what the light supports of an on/off switch,
brightness, white temperature and color.

- Users who may only see lights get the controls disabled. So does everyone when
  Govee can't reach the light.
- While a slider is dragged, a change is sent at most twice a second, which is
  what Govee allows. The last position always wins.
- Changes made elsewhere, such as in the Govee Home app, can take a minute or
  more to show, [because Govee does not tell about them](../govee-backend/README.md#live-updates).

`GoveeControls` has the same controls without the card, for your own pages.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md),
which has a fake Govee account, and `yarn start` here. Sign in as Ada to control
lights, and open `/govee`, or a light such as
`/catalog/default/resource/govee-light-aabbccddeeff0001`.
