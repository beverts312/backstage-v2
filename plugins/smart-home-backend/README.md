# smart-home-backend

One API to see and control the smart home devices in the catalog, whoever makes them. Modules
connect it to [vendors](#vendors). The page with the devices is in
[smart-home](../smart-home/README.md).

## Install

```sh
yarn --cwd packages/backend add @beverts312/backstage-plugin-smart-home-backend @beverts312/backstage-plugin-catalog-backend-module-smart-home
```

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-signals-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-smart-home'),
);
backend.add(import('@beverts312/backstage-plugin-smart-home-backend'));
```

Signals are for live updates. Leave out the first line if your backend has it already, as it can only be added once, and
otherwise add `@backstage/plugin-signals-backend` to the backend's packages too. The app needs
`@backstage/plugin-signals`. Without these, pages update every 30 seconds.

## Vendors

| Vendor        | Modules                                                                                                                                                            | Connect it                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Govee         | [smart-home-backend-module-govee](../smart-home-backend-module-govee/README.md), [catalog-backend-module-govee](../catalog-backend-module-govee/README.md)         | [govee-node](../govee-node/README.md#connecting-an-account)    |
| Philips Hue   | [smart-home-backend-module-hue](../smart-home-backend-module-hue/README.md), [catalog-backend-module-hue](../catalog-backend-module-hue/README.md)                 | [hue-node](../hue-node/README.md#connecting-a-bridge)          |
| Nest          | [smart-home-backend-module-nest](../smart-home-backend-module-nest/README.md), [catalog-backend-module-nest](../catalog-backend-module-nest/README.md)             | [nest-node](../nest-node/README.md#connecting-an-account)      |
| TP-Link Kasa  | [smart-home-backend-module-kasa](../smart-home-backend-module-kasa/README.md); the entities are your own                                                           | [kasa-node](../kasa-node/README.md#connecting-your-devices)    |
| Ring          | [smart-home-backend-module-ring](../smart-home-backend-module-ring/README.md), [catalog-backend-module-ring](../catalog-backend-module-ring/README.md)             | [ring-backend](../ring-backend/README.md)                      |
| UniFi Protect | [smart-home-backend-module-protect](../smart-home-backend-module-protect/README.md), [catalog-backend-module-protect](../catalog-backend-module-protect/README.md) | [protect-node](../protect-node/README.md#connecting-a-console) |

To write one, see
[smart-home-node](../smart-home-node/README.md).

## Permissions

Each capability has [its own](../smart-home-common/README.md#permissions), for the devices of every
vendor.

> **Backstage's default policy lets everyone who is signed in do everything**, also watch cameras.
> Your policy needs a rule for these permissions.

- **A response only has what the caller may see.** Someone who may see sensors but not cameras only gets
  the motion of a doorbell.
- **Access is for every vendor.** Who may see snapshots of Ring's cameras may also see those of Protect. There
  is no setting for one vendor or one camera.
- **A floodlight that goes on when someone is there is a `sensor`**, and not a `light`, which everyone who is
  signed in may see.
- **A device that can do nothing**, such as a bridge, is for everyone who may see devices. Only a `recorder` takes
  `smart-home.camera.read`.
- **What a device can do comes from its provider**, and not from its entity. So an entity that says
  something else gives no access to anything.
- **`spec.protected` of an entity is final.** Nobody can switch such a device or outlet through that
  entity, not even admins.
- **Who may see images also has to be a reader.** `smart-home.camera.view` alone doesn't show that there is a camera,
  so its card has no button.
- **Only users can change something or see video**, and not other services or static tokens.

```yaml
smartHome:
  # Who is told of changes to sensors and cameras, while a page is open. Use the same
  # lists in your policy.
  admins: [group:default/admins]
  access:
    sensor: { readers: [] }
    camera: { readers: [] } # with this repository's policy, also `viewers`, for images
  # When a reading is too old to say how it is now. This is the default.
  staleAfter: { hours: 2 }
```

Make `staleAfter` longer than your vendors take to confirm a reading: Ring's can be an hour old when they
arrive.

## API

All paths start with `/api/smart-home`. A device is a `Device` entity, by its namespace and name.

| Path                                       |                                     |
| ------------------------------------------ | ----------------------------------- |
| `POST /devices/by-refs`                    | The state of up to 200 devices      |
| `GET /devices/{namespace}/{name}`          | The state of one                    |
| `PATCH /devices/{namespace}/{name}`        | Changes one capability              |
| `GET /devices/{namespace}/{name}/snapshot` | The last image of a camera          |
| `POST /devices/{namespace}/{name}/live`    | Starts live video, over WebRTC      |
| `DELETE /live/{id}`                        | Ends it                             |
| `GET /providers`                           | The vendors, and whether each works |

With `capabilities` in the body of `by-refs`, such as `["sensor"]`, only these are in the answer, and vendors are
asked for nothing else. A device with none of them has neither a state nor a problem.

A device with readings has `staleAfterMs`. Stale readings are included: `isStale` and `summarizeRoom` in
[smart-home-common](../smart-home-common/README.md#rooms) take it.

With `by-refs`, a device without a state has a `problem` instead, and doesn't fail the rest:

| Reason           | When                                                                    |
| ---------------- | ----------------------------------------------------------------------- |
| `not-found`      | There is no such entity, or the caller may not see it                   |
| `not-a-device`   | It is of another kind                                                   |
| `invalid`        | The ref or the entity is malformed                                      |
| `no-provider`    | Its provider isn't installed                                            |
| `unknown-device` | The provider has no device with that ID                                 |
| `not-allowed`    | The caller may see nothing of it                                        |
| `unavailable`    | The vendor can't be reached. There may still be the last known readings |

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate` to update the
server types here and the client in `@beverts312/backstage-plugin-smart-home-common`.

## Templates and AI agents

Add `smart-home` to `backend.actions.pluginSources` for these actions. They run as the user, with the same
checks and audit events as the API.

| Action                 | Input                                                            |
| ---------------------- | ---------------------------------------------------------------- |
| `smart-home:get-state` | `targets`: up to 50 entity refs, also of several vendors         |
| `smart-home:set-state` | `targets`, and exactly one of `light`, `switch` and `thermostat` |

```yaml
steps:
  - id: dim
    action: smart-home:set-state
    input:
      targets: [device:default/desk-lamp, device:default/shelf-strip]
      light: { brightness: 40 }
```

For thermostats, give a `temperature` with its `unit`, and it heats or cools to that, whichever the mode does:

```yaml
thermostat: { mode: heat, temperature: 68, unit: fahrenheit }
```

- **`unit` is required with any temperature**: `celsius` or `fahrenheit`. The state in the results is in Celsius,
  and `displayUnit` is what the thermostat shows.
- In the mode `heat-cool`, set `heat` and `cool` instead.
- A temperature can't be set in eco, or while it is off. `eco: false` or a `mode` can be set together with it.

Nothing is changed if a target isn't a device. After that, every target is tried, and if some fail,
the error also says which did work.

## Audit log

Each has the entity, the user and whether it worked, also if it was refused.

| Event          | When                                                     |
| -------------- | -------------------------------------------------------- |
| `state-change` | Something is changed. It has the change                  |
| `snapshot`     | Someone looks at a snapshot                              |
| `live`         | Someone starts live video. Not again while they watch on |

## How often vendors are asked

- **State is only asked for when someone looks**, so a provider without sensors gets no requests for it
  while no page is open.
- **For something that is only a sensor**, that is just for its battery and other diagnostics, and not for
  floor plans, which only ask for `sensor`.
- **What sensors measure is followed all the time**, at an interval that the provider chooses. The latest
  readings are in memory, and nothing older. How many pages are open makes no difference.
- **A snapshot is shared** by everyone who asks for the same camera within 5 seconds, so many at once are one
  request. It is only in memory, and each of them is checked and in the audit log. Only images of up to 20 MB are
  passed on.
- **A provider that fails or is slow doesn't affect the others.** It has 10 seconds to answer, or 30 for
  a change or video. A change that took longer may still happen.
- Every instance of the backend asks for itself, so with several, vendors get more requests.

## Live updates

When something changes, there is a `SmartHomeEvent` on the signals channel `smart-home`. It says which
devices and capabilities changed, but not how: get that from the API. Those about sensors and
cameras only go to the lists in the config above, and all others to everyone who is signed in.

There is none when a reading is only confirmed, unless it was stale. So a page that stays open also has to
ask now and then, or what it shows becomes stale.
