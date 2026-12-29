# places-backend

Lets admins say in which place something is, from its page in Backstage. It is the backend
of the button in [the places plugin](../places/README.md#putting-a-device-in-a-room), and
changes the `contents` of places in the repo of your catalog.

That works for anything in the catalog, also for entities that are generated and so have
no file of their own, such as Nest thermostats and Hue lights.

## Installation

```sh
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-places-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-places-backend'));
```

```yaml
# app-config.yaml
places:
  catalogRepo:
    url: https://github.com/my-org/catalog
    branch: main # the default
    path: places # the default
```

The folder has to be one of your `catalog.locations`, and `integrations.github` needs
`contents: write` on the repo.

## Permissions

It takes `places.placement.write`. In this repository, members of `places.admins` have it:

```yaml
places:
  admins:
    - group:default/home
```

> [!WARNING]
> A permission policy that allows what it doesn't know lets everyone who can sign in do
> this. Only users can, and not other plugins or services.

## What a change does

- It goes **straight to the branch**, without a pull request. The commit says who made it,
  what was put where, and nothing else.
- The entity is added to the `contents` of the place, and **taken out of every other
  place**, with the position it had there. To put it on the floor plan, add a `position`
  [in the file](../places-common/README.md#fields).
- If the place already has it, its position stays.
- Comments and the order of fields stay. Spacing in a file that changes may not.
- Only files directly in the folder are changed. One with a mistake is left alone.
- The catalog reads the folder again right away.
- An audit event `placement-update` says who tried what.

It refuses to move something that has the annotation `places.beverts312.io/located-in`, or
is in a place that is not in the repo, as it would still be there as well.

## API

[openapi.yaml](src/schema/openapi.yaml) has the details. `places-common` has a client that is
generated from it: run `yarn generate` after a change.

| Method and path  | Does                                                              |
| ---------------- | ----------------------------------------------------------------- |
| `PUT /placement` | Puts `entityRef` in `placeRef`, or in no place without `placeRef` |
| `GET /health`    | Whether the plugin runs, without signing in                       |

## Development

Run `yarn start` in [packages/dev-backend](../../packages/dev-backend/README.md), which has a
fake GitHub with the example house. The [e2e tests of places](../places/README.md#development)
use both.
