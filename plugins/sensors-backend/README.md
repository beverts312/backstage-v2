# sensors-backend

The backend of the sensors plugin. It collects what sensors measure, whichever
vendor they are from, gives it to those who may see it, and tells their open pages
when something changes.

> [!NOTE]
> Each vendor needs a module of its own. There is one for
> [Nest thermostats](../sensors-backend-module-nest/README.md),
> [Ring doorbells and cameras](../sensors-backend-module-ring/README.md), and
> [sensors-node](../sensors-node/README.md#adding-a-vendor) has a guide to adding yours.

## Installation

```sh
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-sensors-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-sensors-backend'));
```

The frontend is [sensors](../sensors/README.md).

For live updates, also install `@backstage/plugin-signals-backend`.

```yaml
sensors:
  readers: [group:default/family]
  admins: [group:default/home]
  staleAfter: { hours: 2 } # the default
```

A reading that is older than `staleAfter` no longer says how a room is now. Make it
longer than your vendors take to confirm a reading: Ring's can be an hour old when
they arrive. A bad config, two providers with the same ID or an impossible poll
interval stop the backend from starting.

## Permissions

`sensors.reading.read` is to see readings. It is a basic permission.

**Your permission policy decides who has it.** Backstage's default policy allows it
to everyone who is signed in, and motion shows whether someone is home. In this
repository, only members of `sensors.readers` and `sensors.admins` have it, so
nobody by default.

Live updates only go to `sensors.readers` and `sensors.admins`, whatever your policy
is. Entities, with what they can measure, are visible to anyone who can see them in
the catalog.

## API

Both need `sensors.reading.read`.

| Method and path                          | Does                                              |
| ---------------------------------------- | ------------------------------------------------- |
| `GET /sensors/{kind}/{namespace}/{name}` | The state of the sensor that an entity stands for |
| `POST /sensors/by-refs`                  | The same for up to 200 entities                   |

```sh
curl -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"entityRefs": ["resource:default/office-sensor"]}' \
  http://localhost:7007/api/sensors/sensors/by-refs
```

```json
{
  "staleAfterMs": 7200000,
  "items": [
    {
      "entityRef": "resource:default/office-sensor",
      "state": {
        "reachable": true,
        "readings": {
          "temperature": {
            "value": 21.5,
            "observedAt": "2026-01-01T12:00:00.000Z"
          }
        }
      }
    }
  ]
}
```

- Readings are only those in the entity's `spec.measures`. Take `motion` out, and
  nobody sees it.
- Stale readings are included. `isStale` and `summarizeRoom` in
  [sensors-common](../sensors-common/README.md) take `staleAfterMs`.
- An item without a `state` has a `problem`, whose `reason` is one of these. For a
  single entity, it is a 404.

| Reason           | When                                                    |
| ---------------- | ------------------------------------------------------- |
| `not-found`      | There is no such entity, or the caller may not see it   |
| `not-a-sensor`   | It has no `sensors.beverts312.io/id` annotation         |
| `invalid`        | The ref, the annotation or `spec.measures` is malformed |
| `no-provider`    | The provider in the annotation isn't installed          |
| `unknown-sensor` | The provider has no sensor with that ID                 |

The spec is in `src/schema/openapi.yaml`. After changing it, run `yarn generate` to
update the server types here and the client in
`@beverts312/backstage-plugin-sensors-common`.

## How readings are kept

The latest state of every sensor is in memory, and nothing older. Each provider is
polled at its own interval, or every minute, and may push in between. How many pages
are open makes no difference to a vendor.

A provider that fails, or takes longer than 30 seconds, doesn't affect the others.
Its sensors show as unreachable, with their last readings, until it works again. The
log says so once.

Every instance of the backend polls for itself, so with several, vendors get more
requests.

## Live updates

When something changes, the plugin sends a `SensorsEvent` on the `sensors` signals
channel (`SENSORS_SIGNALS_CHANNEL`). It has the annotations of the sensors that
changed, but not their readings. Get those from the API.

There is none when a reading is only confirmed, which most are at every poll. So a
page that stays open also has to ask now and then, or what it shows becomes stale.
