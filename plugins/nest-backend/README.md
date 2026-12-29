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

## Templates and AI agents

Two actions are in Backstage's actions registry. Software templates and MCP
clients can use them once `nest` is a plugin source:

```yaml
backend:
  actions:
    pluginSources:
      - nest
```

| Action           | Permission           | Input                                                                         |
| ---------------- | -------------------- | ----------------------------------------------------------------------------- |
| `nest:get-state` | `nest.state.read`    | `targets`                                                                     |
| `nest:set-state` | `nest.state.control` | `targets`, and `mode`, `eco`, and `temperature` or `heat` and `cool` + `unit` |

`targets` are the entity refs of up to 50 thermostats. Both return `results`, with
the `target`, `name`, `displayUnit`, `modes` and `state` of each. Temperatures in the
state are in Celsius.

```yaml
steps:
  - id: set
    name: Warm up
    action: nest:set-state
    input:
      targets: ${{ parameters.targets }}
      mode: heat
      temperature: 68
      unit: fahrenheit
```

- **`unit` is required with any temperature**: `celsius` or `fahrenheit`.
- `temperature` is what to heat to in the mode `heat`, and to cool to in the mode
  `cool`. In `heat-cool`, set `heat` and `cool` instead.
- They run as the user who started the template or signed in to the MCP client,
  with the same permissions, `nest.limits` and audit events as the API. A static
  token is not a user, so it can't change thermostats.
- `nest:set-state` changes nothing if a target is not a Nest thermostat in the
  catalog. Otherwise it tries every target, and fails if any of them did. The error
  says which, and which did work.
- Google allows ten commands a minute for the whole account, and a change can take
  up to three for each thermostat.
- MCP clients are told that `nest.set-state` is destructive, so that they ask first.
  It is up to the client whether it does.
- A failed template step only shows the HTTP status, such as `403 Forbidden`, because
  Backstage leaves out the error of registered actions. The backend log has it, and
  MCP clients are told.
- A dry run of a template skips `nest:set-state`.

[hue-backend](../hue-backend/README.md#from-an-mcp-client) explains how to connect an
MCP client. The tools are `nest.get-state` and `nest.set-state`.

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
