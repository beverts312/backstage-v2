# nest-backend

The backend of the Nest plugin. It lets users see and control the thermostats of the
Google account in the app config, and tells open pages when something changes.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-nest-backend'));
```

For live updates, also install `@backstage/plugin-signals-backend`.

[nest-node](../nest-node/README.md) explains how to connect an account. Without one,
there are no thermostats.

## Permissions

`nest.state.read` is to see thermostats and what they report, and
`nest.state.control` to set the temperature, mode and eco. Both are basic
permissions.

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in. In this repository, signed-in
users may see thermostats, and only members of `nest.admins` may control them:

```yaml
nest:
  admins:
    - group:default/home
```

Every attempt to change a thermostat is an audit event, `nest.state-change`, with
the user, the thermostat, the change and the outcome. That includes refused ones,
except those whose fields or types are wrong.

One change can take several commands, such as turning eco off and then setting the
temperature. If a later one fails, the event says that the change failed, although
the first ones worked.

## API

| Method and path           | Permission           | Does                             |
| ------------------------- | -------------------- | -------------------------------- |
| `GET /thermostats`        | `nest.state.read`    | Every thermostat, with its state |
| `GET /thermostats/{id}`   | `nest.state.read`    | One thermostat, with its state   |
| `PATCH /thermostats/{id}` | `nest.state.control` | Change the state of a thermostat |

```sh
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"eco": false, "mode": "heat", "heatCelsius": 20}' \
  http://localhost:7007/api/nest/thermostats/$ID
```

Temperatures are in Celsius, whatever the thermostat shows. A temperature can only
be set in a mode that uses it, and not in eco, but one change can do all of it.
Only users can change thermostats, not other services. When something is wrong:

| Status | When                                                                                         |
| ------ | -------------------------------------------------------------------------------------------- |
| 400    | The thermostat can't do it as it is now, or a temperature is outside `nest.limits`. Says why |
| 429    | Too many requests for Google's limits. The message says when to try again                    |
| 502    | Google refused the change, e.g. because the thermostat is offline                            |
| 503    | Nest can't be used. The log says why                                                         |

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-nest-common`.

## Live updates

When something changes, the plugin sends a `NestEvent` on the `nest` signals channel
(`NEST_SIGNALS_CHANNEL`). Every signed-in user gets it, so it names the thermostats
that changed but not their state. Get that from the API.

Changes made elsewhere, such as on the thermostat, are sent as Google tells about
them. That needs `nest.events`: without it, they are only noticed when someone asks
for the state.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-nest-account)
runs this plugin with a fake account, mock users and the permission policy.
