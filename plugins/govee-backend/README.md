# govee-backend

The backend of the Govee plugin. It lets users see and control the lights of the
Govee account in the app config, and tells open pages when something changes.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-govee-backend'));
```

For live updates, also install `@backstage/plugin-signals-backend`.

[govee-node](../govee-node/README.md#connecting-an-account) explains how to
connect an account. Without one, there are no lights.

## Permissions

`govee.state.read` is to see lights, and `govee.state.control` to change them.
Both are basic permissions.

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in. In this repository, signed-in
users may see lights, and only members of `govee.admins` may control them:

```yaml
govee:
  admins:
    - group:default/home
```

Every attempt to change a light is an audit event, `govee.state-change`, with the
user, the light, the change and the outcome. That includes refused ones.

## API

| Method and path      | Permission            | Does                        |
| -------------------- | --------------------- | --------------------------- |
| `GET /lights`        | `govee.state.read`    | Every light, with its state |
| `GET /lights/{id}`   | `govee.state.read`    | One light, with its state   |
| `PATCH /lights/{id}` | `govee.state.control` | Change the state of a light |

```sh
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"brightness": 40, "color": "#ff8800"}' \
  http://localhost:7007/api/govee/lights/AA:BB:CC:DD:EE:FF:00:11
```

Only users can change lights, not other services. When something is wrong:

| Status | When                                                               |
| ------ | ------------------------------------------------------------------ |
| 400    | The change is not valid, or not something the light can do         |
| 429    | Govee had too many requests. The message says when to try again    |
| 502    | Govee refused the change, e.g. because the light has no connection |
| 503    | Govee can't be used. The log says why                              |

`GET /lights` still lists a light if Govee does not give its state, without one.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-govee-common`.

## Live updates

When something changes, the plugin sends a `GoveeEvent` on the `govee` signals
channel (`GOVEE_SIGNALS_CHANNEL`). Every signed-in user gets it, so it names the
lights that changed but not their state. Get that from the API.

**Changes made elsewhere, such as in the Govee Home app, are only noticed when
someone asks for the state**, because Govee does not tell about them. A state is
kept for [at least 30 seconds](../govee-node/README.md#request-limits).

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs this plugin with a fake account, mock users and the permission policy.
