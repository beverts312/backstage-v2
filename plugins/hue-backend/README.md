# hue-backend

The backend of the Philips Hue plugin. It lets users see and control the lights
of the bridges in the app config, and tells open pages when something changes.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-hue-backend'));
```

For live updates, also install `@backstage/plugin-signals-backend`.

[hue-node](../hue-node/README.md#connecting-a-bridge) explains how to connect a
bridge. Without one, the plugin does nothing.

## Permissions

`hue.state.read` is to see lights, and `hue.state.control` to change them. Both
are basic permissions.

**Your permission policy decides who has them.** Backstage's default policy
allows everything to everyone who is signed in. In this repository, signed-in
users may see lights, and only members of `hue.admins` may control them:

```yaml
hue:
  admins:
    - group:default/home
```

Every attempt to change a light is an audit event, `hue.state-change`, with the
user, the light, the change and the outcome. That includes refused ones.

## API

| Method and path                          | Permission          | Does                                            |
| ---------------------------------------- | ------------------- | ----------------------------------------------- |
| `GET /resources`                         | `hue.state.read`    | Every bridge, and what is on the connected ones |
| `GET /bridges/{bridge}/resources/{id}`   | `hue.state.read`    | One device, room or zone, with its state        |
| `PATCH /bridges/{bridge}/resources/{id}` | `hue.state.control` | Change the state of a light, room or zone       |

```sh
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"brightness": 40, "color": "#ff8800"}' \
  http://localhost:7007/api/hue/bridges/home/resources/$ID
```

Only users can change lights, not other services. A change that is not valid,
or not something the light can do, gives a 400. A light that the bridge cannot
reach gives a 502, and a bridge that is offline a 503.

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-hue-common`.

## Templates and AI agents

Two actions are in Backstage's actions registry. Software templates and MCP
clients can use them once `hue` is a plugin source:

```yaml
backend:
  actions:
    pluginSources:
      - hue
```

| Action          | Permission          | Input                                                           |
| --------------- | ------------------- | --------------------------------------------------------------- |
| `hue:get-state` | `hue.state.read`    | `targets`                                                       |
| `hue:set-state` | `hue.state.control` | `targets`, and `on`, `brightness`, `color` and/or `temperature` |

`targets` are the entity refs of up to 50 lights, rooms and zones. Both return
`results`, with the `target`, `name` and `state` of each.

```yaml
steps:
  - id: set
    name: Turn on the lights
    action: hue:set-state
    input:
      targets: ${{ parameters.targets }}
      brightness: 40
```

- They run as the user who started the template or signed in to the MCP client,
  with the same permissions and audit events as the API. A static token is not a
  user, so it can't change lights.
- `hue:set-state` changes nothing if a target is not a light, room or zone in the
  catalog. Otherwise it tries every target, and fails if any of them did. The
  error says which, and which did work.
- A failed template step only shows the HTTP status, such as `403 Forbidden`,
  because Backstage leaves out the error of registered actions. The backend log
  has it, and MCP clients are told.
- A dry run of a template skips `hue:set-state`.

There are [two example templates](../hue/README.md#3-add-a-template): one sets
lights that are picked with `MultiEntityPicker`, and one shows the result of a
template on a light.

### From an MCP client

Install `@backstage/plugin-mcp-actions-backend`. The server is at
`/api/mcp-actions/v1`, and the tools are `hue.get-state` and `hue.set-state`.

To change lights, the client has to sign in as a user. That takes the
`@backstage/plugin-auth` frontend plugin, and this config:

```yaml
auth:
  clientIdMetadataDocuments:
    enabled: true
```

The client then opens Backstage, where you approve it, and can do what you can.
**That goes for every action in `pluginSources`, not only lights**, so think about
it before you turn it on for a Backstage that is on the internet. In this
repository it is on in production only, for Claude on the user's own computer; see
[AI agents](../../docs/ai-agents.md). [Backstage's documentation](https://backstage.io/docs/ai/mcp-actions) has how to
limit the clients, and how to set them up.

With a static token, a client can see lights but not change them.

## Live updates

When something changes, whoever changed it, the plugin sends a `HueEvent` on the
`hue` signals channel (`HUE_SIGNALS_CHANNEL`). Every signed-in user gets it, so
it names the lights that changed but not their state. Get that from the API.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md)
runs this plugin with a fake bridge, mock users and the permission policy.
