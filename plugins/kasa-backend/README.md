# kasa-backend

The backend of the Kasa plugin: an API to see and switch TP-Link Kasa plugs, power
strips, wall switches and dimmers, with permission checks, audit events and live
updates. It talks to them over the local network, without TP-Link's cloud.

[kasa](../kasa/README.md) has the card for entity pages.

## Installation

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-kasa-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-signals-backend'));
backend.add(import('@beverts312/backstage-plugin-kasa-backend'));
```

## Connecting devices

The devices are those in the catalog. Their addresses come from UniFi, so this needs
[a UniFi console](../ubiquiti-node/README.md) in `ubiquiti.consoles`.

1. [Import the device](../ubiquiti/README.md) from the **Clients** tab of its UniFi
   site, with **Kasa device** turned on, or write its entity yourself.
2. Its file then has these annotations:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Resource
metadata:
  name: desk-strip
  title: Desk strip
  annotations:
    ubiquiti.beverts312.io/client-mac: '00:00:5e:00:53:32'
    kasa.beverts312.io/device: 'true'
    # Optional, see below.
    kasa.beverts312.io/protected: '3'
spec:
  type: power-strip
  owner: group:default/home
```

A power strip is one entity, with all its outlets. The kind and type can be anything.

The catalog and UniFi are read every 30 seconds, so a device that gets another
address is found again, and none need a reserved one. While UniFi can't be reached,
devices are looked for where they last were. After Backstage restarts, they stay
offline until UniFi answers.

Not supported are bulbs, light strips, Tapo devices, and Kasa devices whose
firmware needs a TP-Link login. **A firmware update can add that login**, so turn
off automatic updates in the Kasa app. Such a device refuses the connection, and
is offline here. [`check-real-devices.mjs`](../kasa-node/docs/real-devices.md#checking-the-devices)
shows which of yours work.

**Anyone on your network can switch these devices**, with or without Backstage.
They have no password.

## Protecting devices

A plug can power anything. What must stay on, such as a freezer or the router, can be
protected with `kasa.beverts312.io/protected` on its entity: `'true'` for the whole
device, or the numbers of outlets of a strip, such as `'1,3'`.

These can be seen, but nobody can switch them from Backstage. A strip with a
protected outlet can't be switched as a whole. In doubt more is protected, for
example the whole strip if it doesn't have that outlet, and the log says so.

**Whoever can change the entity can also take its protection away.** It is there to
prevent accidents, and is no defense against people who may edit the catalog.

## Who may do what

`kasa.state.read` is to see devices and whether they are on, and
`kasa.state.control` to switch and dim them.

The app's
[permission policy](../permission-backend-module-app-policy/README.md) lets
signed-in users see devices, and only `kasa.admins` control them:

```yaml
kasa:
  admins:
    - group:default/home
```

With no `kasa.admins`, nobody can control devices. Static tokens never can, as only
users may. Admins can't switch
[protected devices](#protecting-devices) either.

## API

| Method and path                            | Permission           | Does                         |
| ------------------------------------------ | -------------------- | ---------------------------- |
| `GET /devices`                             | `kasa.state.read`    | Every device, with its state |
| `GET /devices/{kind}/{namespace}/{name}`   | `kasa.state.read`    | One device, by its entity    |
| `PATCH /devices/{kind}/{namespace}/{name}` | `kasa.state.control` | Switch or dim a device       |

This turns on the second outlet of a strip. Without `outlet`, it is all of them:

```sh
curl -X PATCH -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"on": true, "outlet": 2}' \
  http://localhost:7007/api/kasa/devices/resource/default/desk-strip
```

A dimmer also takes `brightness`, from 1 to 100, which turns it on. When something is
wrong:

| Status | When                                                               |
| ------ | ------------------------------------------------------------------ |
| 400    | The device can't do it. Says why                                   |
| 403    | You may not switch devices, or this one is protected. Says which   |
| 404    | No entity with that name is a Kasa device                          |
| 502    | The device refused, or the connection was lost and it did not work |
| 503    | The device can't be reached. The log says why, with its address    |

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate`
to update the server types here and the client in
`@beverts312/backstage-plugin-kasa-common`.

## Templates and AI agents

Two actions are in Backstage's actions registry. Software templates and MCP
clients can use them once `kasa` is a plugin source:

```yaml
backend:
  actions:
    pluginSources:
      - kasa
```

| Action           | Permission           | Input                                               |
| ---------------- | -------------------- | --------------------------------------------------- |
| `kasa:get-state` | `kasa.state.read`    | `targets`                                           |
| `kasa:set-state` | `kasa.state.control` | `targets`, and `on` or `brightness`. Maybe `outlet` |

`targets` are the entity refs of up to 50 devices. Both return `results`, with the
`target`, `name`, `state` and whether it is `protected` of each. `outlet` is the number
of one outlet of a strip, and only goes with a single target.

```yaml
steps:
  - id: set
    name: Turn on the monitor
    action: kasa:set-state
    input:
      targets: [resource:default/desk-strip]
      outlet: 1
      on: true
```

- They run as the user who started the template or signed in to the MCP client,
  with the same permissions, [protection](#protecting-devices) and audit events as the
  API. A static token is not a user, so it can't switch devices.
- **An AI agent of an admin can switch every device that isn't protected.** Many MCP
  clients ask before they do, as `kasa.set-state` is marked as destructive.
- `kasa:set-state` changes nothing if a target is not a Kasa device in the
  catalog. Otherwise it tries every target, and fails if any of them did. The
  error says which, and which did work.
- A failed template step only shows the HTTP status, such as `403 Forbidden`,
  because Backstage leaves out the error of registered actions. The backend log
  has it, and MCP clients are told.
- A dry run of a template skips `kasa:set-state`.

[hue-backend](../hue-backend/README.md#from-an-mcp-client) explains how to
connect an MCP client. The tools are `kasa.get-state` and `kasa.set-state`.

## Live updates

When devices change, are added or go away, there is a signal on the channel `kasa`:
`{ "entityRefs": ["resource:default/desk-strip"] }`. Everyone who is signed in gets it,
so it doesn't say what changed: ask the API. A change made at the wall shows after the
next poll, within 10 seconds unless `kasa.pollInterval` says otherwise.

## Audit events

Every attempt to change a device is an audit event, `kasa.state-change`, with the
user, the device, the change and the outcome. That includes refused ones, also for
protected devices.

Switching a strip takes a command for each outlet. If a later one fails, the event
says that the change failed, although the first ones worked.
