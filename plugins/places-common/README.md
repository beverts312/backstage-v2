# @beverts312/backstage-plugin-places-common

The `Place` catalog kind, for buildings, rooms and outdoor places, and geometry
helpers for drawing them.

## Exports

- **Constants** (`constants.ts`): `PLACES_PLUGIN_ID`, `PLACE_API_VERSION`,
  `PLACE_KIND` and `LOCATED_IN_ANNOTATION`.
- **Types** (`types.ts`): `PlaceEntity`, and the parsed specs `BuildingSpec`,
  `RoomSpec` and `OutdoorSpec`.
- **Entity helpers** (`entity.ts`): `isPlace`, `isBuilding`, `isRoom`, `isOutdoor`,
  `getPlaceSpec`, which validates and reads a place, and `getLocatedIn`, which
  reads the annotation that puts any entity in a place.
- **Layouts** (`layout.ts`): `PlaceLayout`, the measurements of a place as the
  [backend](../places-backend/README.md#layouts) keeps them, `parsePlaceLayout`, which
  validates one, `applyLayout`, which gives a parsed spec those measurements, and
  `getSpecLayout`, which reads them from a spec.
- **Geometry** (`geometry.ts`): `getBounds`, `getArea`, `isPointInPolygon` and
  `roomToFloor`.
- **Heights** (`heights.ts`): `getFloorElevations`, `getRoomHeight`, and
  `getFloorViews`, which says whether a floor can be shown in 3D, as a plan or only
  as a layout.

## Fields

A place has `apiVersion: places.beverts312.io/v1alpha1`, `kind: Place` and one
of these specs. Any other field is an error. Entity refs without a namespace
use the place's own.

| Field      | Building                                                                         | Room                                                                                 | Outdoor place                                                     |
| ---------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `type`     | `building`                                                                       | `room`                                                                               | `outdoor`                                                         |
| `owner`    | Required. A `Group` by default.                                                  | The same.                                                                            | The same.                                                         |
| `category` | Free text, such as `house`.                                                      | Free text, such as `kitchen`.                                                        | Free text, such as `yard`, `patio` or `driveway`.                 |
| `address`  | `street`, `city`, `region`, `postalCode` and `country`, all optional text.       |                                                                                      |                                                                   |
| `units`    | `m` (default) or `ft`, for the building and its rooms.                           |                                                                                      |                                                                   |
| `floors`   | `id` and optional `title`, `height` and `elevation` of each, from bottom to top. |                                                                                      |                                                                   |
| `parent`   |                                                                                  | Required. The building.                                                              | The same.                                                         |
| `floor`    |                                                                                  | The `id` of a floor. Required with an outline.                                       | The `id` of the floor it is level with. Required with an outline. |
| `outline`  |                                                                                  | `{ x, y, width, depth }`, or `{ points: [[x, y], …] }` with at least three corners.  | The same.                                                         |
| `height`   |                                                                                  | From its floor to its ceiling, if not that of the building's floor.                  |                                                                   |
| `openings` |                                                                                  | Doors and windows: `{ type: door, from: [x, y], to: [x, y] }`. They need an outline. |                                                                   |
| `contents` | What is in the building but not in a room. See below.                            | What is in the room.                                                                 | What is there.                                                    |

`units`, `outline`, `openings`, a `height` or `elevation`, and the `position`, `size` and
`rotation` below are **deprecated** if you have the
[places backend](../places-backend/README.md#layouts), which keeps them in its database.
They are only used for a place that has no layout there.

Each item in `contents` has:

| Field      |                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `ref`      | Required. The entity, a `Resource` by default.                                                                                             |
| `position` | `{ x, y }` of the middle of the item, and optionally `z`, how high it is above the floor. Without a position, the item is not on the plan. |
| `size`     | `{ width, depth }` before it is rotated.                                                                                                   |
| `rotation` | Degrees clockwise.                                                                                                                         |
| `floor`    | Only in a building: the `id` of one of its floors. Required with a position.                                                               |

`x` goes right and `y` goes down. Outlines, openings and the positions of a
building's items are measured on the floor, from a point that you choose and
use for the whole building. Positions in a room are from the top left corner of
the room, so moving the room moves what is in it. If the room isn't a rectangle,
that is the corner of the smallest rectangle around it.

An outdoor place works as a room does, without walls: `openings` is an error. Its
outline is measured from the same point as the rooms, so what is to the left of
the building or above it on the plan has a negative `x` or `y`. It may go around
or under the building, which is drawn on top.

### Heights

Heights are optional, and in the building's units. They have to be above zero, and
don't change the 2D plan. With them, [places](../places/README.md#3d) can show a floor
in 3D.

A floor's `height` is from its floor to its ceiling. Its `elevation` is how high its
floor is above a zero height that you choose for the building:

- Without an `elevation`, a floor is right on top of the one below it, and the
  lowest is at 0. Give one to leave space for what is between floors.
- A basement needs its own, below zero, if the ground floor should be at 0. Give the
  ground floor one too, or it is right on top of the basement.
- Above a floor without a `height`, a floor needs its own.
- Floors may overlap, as split levels do.

An item without a `z` is on the floor. A `z` is never negative. An outdoor place has
no height, and is level with its floor.
