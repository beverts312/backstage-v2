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
- **Geometry** (`geometry.ts`): `getBounds`, `getArea`, `isPointInPolygon` and
  `roomToFloor`.

## Fields

A place has `apiVersion: places.beverts312.io/v1alpha1`, `kind: Place` and one
of these specs. Any other field is an error. Entity refs without a namespace
use the place's own.

| Field      | Building                                                                   | Room                                                                                 | Outdoor place                                                     |
| ---------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `type`     | `building`                                                                 | `room`                                                                               | `outdoor`                                                         |
| `owner`    | Required. A `Group` by default.                                            | The same.                                                                            | The same.                                                         |
| `category` | Free text, such as `house`.                                                | Free text, such as `kitchen`.                                                        | Free text, such as `yard`, `patio` or `driveway`.                 |
| `address`  | `street`, `city`, `region`, `postalCode` and `country`, all optional text. |                                                                                      |                                                                   |
| `units`    | `m` (default) or `ft`, for the building and its rooms.                     |                                                                                      |                                                                   |
| `floors`   | `id` and optional `title` of each, from bottom to top.                     |                                                                                      |                                                                   |
| `parent`   |                                                                            | Required. The building.                                                              | The same.                                                         |
| `floor`    |                                                                            | The `id` of a floor. Required with an outline.                                       | The `id` of the floor it is level with. Required with an outline. |
| `outline`  |                                                                            | `{ x, y, width, depth }`, or `{ points: [[x, y], …] }` with at least three corners.  | The same.                                                         |
| `openings` |                                                                            | Doors and windows: `{ type: door, from: [x, y], to: [x, y] }`. They need an outline. |                                                                   |
| `contents` | What is in the building but not in a room. See below.                      | What is in the room.                                                                 | What is there.                                                    |

Each item in `contents` has:

| Field      |                                                                                |
| ---------- | ------------------------------------------------------------------------------ |
| `ref`      | Required. The entity, a `Resource` by default.                                 |
| `position` | `{ x, y }` of the middle of the item. Without it, the item is not on the plan. |
| `size`     | `{ width, depth }` before it is rotated.                                       |
| `rotation` | Degrees clockwise.                                                             |
| `floor`    | Only in a building: the `id` of one of its floors. Required with a position.   |

`x` goes right and `y` goes down. Outlines, openings and the positions of a
building's items are measured on the floor, from a point that you choose and
use for the whole building. Positions in a room are from the top left corner of
the room, so moving the room moves what is in it. If the room isn't a rectangle,
that is the corner of the smallest rectangle around it.

An outdoor place works as a room does, without walls: `openings` is an error. Its
outline is measured from the same point as the rooms, so what is to the left of
the building or above it on the plan has a negative `x` or `y`. It may go around
or under the building, which is drawn on top.
