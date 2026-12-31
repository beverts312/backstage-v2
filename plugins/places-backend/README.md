# places-backend

The backend of [the places plugin](../places/README.md). It does two things:

- **Keeps layouts:** where each place is, how big it is, and where things are in it. They
  are in its database, so a change needs no commit. See [Layouts](#layouts).
- **Lets admins say in which place something is**, from
  [its page](../places/README.md#putting-a-device-in-a-room). That changes the `contents` of
  places in the repo of your catalog.

The second works for anything in the catalog, also for entities that are generated and so have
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

`places.catalogRepo` is only for changing in which place something is. The folder has to be one of your `catalog.locations`, and `integrations.github` needs
`contents: write` on the repo.

## Permissions

| Permission               | To                                              |
| ------------------------ | ----------------------------------------------- |
| `places.placement.write` | Change in which place something is              |
| `places.layout.write`    | Change where places and things are, and how big |

Whoever can read a place in the catalog can read its layout. In this repository, members of
`places.admins` have both permissions:

```yaml
places:
  admins:
    - group:default/home
```

> [!WARNING]
> A permission policy that allows what it doesn't know lets everyone who can sign in do
> this. Only users can, and not other plugins or services.

## Layouts

The catalog says what exists and what belongs to what. The database says where it is and
how big:

| In the catalog                                             | In the database                                             |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| A building, with the `id`, `title` and order of its floors | Its `units`, and the `height` and `elevation` of each floor |
| A room or outdoor place, with its `parent` and `floor`     | Its `outline`, `openings` and `height`                      |
| What is in a place, by its `contents` or an annotation     | The `position`, `size` and `rotation` of each thing         |

- **All of it has [an editor](../places/README.md#editing-the-plan)**, for those who have
  `places.layout.write`. [Your first building](../places/README.md#your-first-building) goes
  from an empty one to a room with something in it. There is also
  [the API](#api), and what is in the YAML can be
  [imported](../places/README.md#importing-measurements).
- **Measurements in the YAML of a place are only used until it has a layout here.** The two
  are never mixed.
- Something that moves to another place in Backstage loses its position in the old one.
- The layout of a place that is no longer in the catalog is kept, and used again if the
  place comes back under the same name.

### History

Every version of each layout is kept, with who saved it and when. What was saved together is
one change of the building. [**History**](../places/README.md#history-and-files) on its floor
plan shows and restores them.

- **Restoring is a new save** of the building and all its rooms and outdoor places, so it can
  be undone too. Those that had no layout then have none again, and those that are no longer
  in the catalog stay as they are.
- History that is from before an upgrade to this version is not there: it starts with the
  layouts that are in the database then.
- Nothing is ever removed from it.

> [!WARNING]
> The history is in the same database, so it is no backup.
> [Back up the database](../../docs/deployment.md#backups).

## What changing the place does

- It goes **straight to the branch**, without a pull request. The commit says who made it,
  what was put where, and nothing else.
- The entity is added to the `contents` of the place, and **taken out of every other
  place**, with the position it had there.
- If the place already has it, its position stays.
- Comments and the order of fields stay. Spacing in a file that changes may not.
- Only files directly in the folder are changed. One with a mistake is left alone.
- The catalog reads the folder again right away.
- Several things can be put in places at once. That is still one commit, and nothing is changed if
  one of them can't be.
- An audit event `placement-update` says who tried what, for each thing.

It refuses to move something that has the annotation `places.beverts312.io/located-in`, or
is in a place that is not in the repo, as it would still be there as well.

## API

[openapi.yaml](src/schema/openapi.yaml) has the details. `places-common` has a client that is
generated from it: run `yarn generate` after a change.

| Method and path                              | Does                                                                                                                                                                                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUT /placement`                             | Puts `entityRef` in `placeRef`, or in no place without `placeRef`                                                                                                                                                                    |
| `PUT /placements`                            | The same for each of `placements`, in one commit. All or none: if some can't be, the message says which and why                                                                                                                      |
| `POST /layouts/query`                        | The layouts of the places in `placeRefs`, with their versions. Leaves out those that have none or that the caller can't read                                                                                                         |
| `PUT /layouts`                               | Saves the layouts of one or more places, all or none. Each has the `version` that it is a change of, or 0 for the first. 409 if there is a newer one. An audit event `layouts-update` says for which places, without what is in them |
| `GET /layouts/history?buildingRef=`          | The saves that changed a building or its rooms and outdoor places, the newest first, 50 at a time. `before` is the ID of the last one, for the next page                                                                             |
| `GET /layouts/history/{saveId}?buildingRef=` | The layouts as they were right after a save                                                                                                                                                                                          |
| `POST /layouts/restore`                      | Makes the layouts of `buildingRef` what they were after `saveId`. An audit event `layouts-restore` says of which                                                                                                                     |
| `GET /health`                                | Whether the plugin runs, without signing in                                                                                                                                                                                          |

## Development

Run `yarn start` in [packages/dev-backend](../../packages/dev-backend/README.md), which has a
fake GitHub with the example house. The [e2e tests of places](../places/README.md#development)
use both.
