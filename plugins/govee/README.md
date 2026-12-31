# @beverts312/backstage-plugin-govee

Controls for Govee lights in Backstage. Built on the new frontend system.

![The controls of a light on its entity page](docs/controls.png)

## Getting started

From no API key to a template that sets your lights.

### 1. Install the plugins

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

The app in this repository has all of this.

### 2. Connect your account

Your lights have to be on Wi-Fi and in the Govee Home app. In the app, open the
settings from your profile and choose **Apply for API Key**. Govee sends the key
by email. **A new key disables the ones you had.**

The key can control every device in the account, so keep it out of git. Set it
as `GOVEE_API_KEY` in the backend's environment, and add this to the config:

```yaml
govee:
  apiKey: ${GOVEE_API_KEY}
  # Who may control the lights. Nobody, until you say so.
  admins:
    - group:default/home
  # Who owns the entities.
  catalog:
    owner: group:default/home
```

`govee.admins` is read by this repository's permission policy. With another
policy, [decide there](../govee-backend/README.md#permissions) who gets
`govee.state.control`.

With this repository's Docker setup,
[the key and the config go in `deploy/`](../govee-node/README.md#with-docker).

Restart the backend. The lights are at `/govee`, and in the catalog as resources.
If something is missing:

| You see                      | Because                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| "No Govee account is set up" | `govee.apiKey` is not in the config the backend uses                                       |
| "Govee is not available"     | Govee can't be reached or refuses the key. The backend log says which                      |
| a light is not there         | Govee's cloud can't control it, or it is a group. The backend log names lights it left out |
| the controls are disabled    | you are not in `govee.admins`, or Govee can't reach the light                              |

### 3. Add a template

Copy
[`govee-template.yaml`](../../packages/dev-backend/examples/govee-template.yaml)
to where your catalog reads templates from, and change its `spec.owner`. The
action it uses needs `govee` in
[`backend.actions.pluginSources`](../govee-backend/README.md#templates-and-ai-agents).

### 4. Run it

Open **Create**, choose **Set Govee lights**, pick your lights and run it. You
have to be in `govee.admins`: templates run as the user who starts them. For
anyone else the step fails with `403 Forbidden`, and so does the template. Keep
that in mind before you add a light to a template that others use.

## What it adds

**Lights page** (`page:govee`) is at `/govee`, and in the sidebar as Govee
lights. It has all lights with their controls, a filter, and links to their
entities.

![The lights page](docs/page.png)

Leaving it open does not use up Govee's daily limit: every page shares
[what the backend knows](../govee-node/README.md#request-limits). With the
[lights](../lights/README.md) plugin, the same lights are also on its page
(`devices:govee`), `/devices`. To leave this page out, or change its path
or title:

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

Below them are the light's device ID and the Bluetooth MAC address in it. That is the
last six bytes, which Govee doesn't document, so it may not hold for every model. The
Wi-Fi address, which your router shows, is another one that Govee doesn't tell.

`GoveeControls` has the same controls without the card, for your own pages.

## On floor plans

With the [places](../places/README.md) plugin, clicking a light on a floor plan opens an overlay with its controls.

## More

- [govee-backend](../govee-backend/README.md): permissions, the API, and the
  actions for templates and AI agents.
- [catalog-backend-module-govee](../catalog-backend-module-govee/README.md): the
  entities, and how to put a light in a room.
- [govee-node](../govee-node/README.md): request limits, and using the lights in
  your own backend plugin.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md),
which has a fake Govee account, and `yarn start` here. Sign in as Ada to control
lights, and open `/govee`, or a light such as
`/catalog/default/resource/govee-light-aabbccddeeff0001`.

The e2e tests also run in CI. To run only them, from the root directory:

```sh
E2E_ONLY=govee yarn test:e2e --project=@beverts312/backstage-plugin-govee
```
