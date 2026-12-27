# @beverts312/backstage-plugin-places

Floor plans for buildings and rooms in the Backstage catalog.

![The floor plan of a house, with a list of its rooms and what is in them](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/places/docs/floor-plan.png)

It adds these to the entity pages of buildings and rooms, which come from
[catalog-backend-module-places](../catalog-backend-module-places/README.md):

- **A card** on the overview. For a building: its address with a map link, its
  floors, how many rooms it has and their area. For a room: its building, floor
  and area.
- **A Floor plan tab**, with a list of everything in the place beside the plan.
  A building's has a switch for the floor, and `?floor=<id>` in the URL opens
  one.

Everything that is in a place gets a **Located in** card, with its building, floor
and room, and the floor plan with it pointed out. It works for entities of any
kind, whether the place lists them or they have the
`places.beverts312.io/located-in` annotation.

The list beside a plan also has what isn't on the plan. Something a place lists that isn't in
the catalog shows as such, and so does a room on a floor that its building
doesn't have.

"Open map" goes to Google Maps with the address. Nothing is sent there before
it is clicked.

## Installation

```sh
yarn --cwd packages/app add @beverts312/backstage-plugin-places
```

With `app.packages: all`, the app finds it. Otherwise add it to the `features`
of `createApp`:

```tsx
import placesPlugin from '@beverts312/backstage-plugin-places';

export default createApp({ features: [placesPlugin] });
```

Its extensions are `entity-card:places/overview`,
`entity-card:places/located-in` and `entity-content:places/plan`, which can be configured or turned off under
`app.extensions`.

## Components

```tsx
import {
  FloorPlan,
  FloorPlanList,
} from '@beverts312/backstage-plugin-places';

const floor = {
  label: 'Ground floor',
  rooms: [
    {
      ref: 'place:default/office',
      title: 'Office',
      href: '/catalog/default/place/office',
      outline: [
        { x: 0, y: 0 },
        { x: 11, y: 0 },
        { x: 11, y: 10 },
        { x: 0, y: 10 },
      ],
      items: [
        {
          ref: 'resource:default/desk-lamp',
          title: 'Desk lamp',
          type: 'hue-light',
          position: { x: 2, y: 3 },
        },
      ],
    },
  ],
};

<FloorPlan {...floor} />
<FloorPlanList {...floor} />
```

- **`FloorPlan`** draws a floor, or a single room, to scale. Outlines, openings
  and positions are as in a parsed `Place`; see
  [places-common](../places-common/README.md#fields).
- **`FloorPlanList`** has the same as a list, and also what has no outline or
  position, so can't be drawn. Show it with every plan.

An item's icon depends on words in its `type`, such as `light`, `printer` or
`camera`, or on its kind if it is a component, system, user or group.

Items too close together to click are moved apart, with a line to where they
are. Zooming in puts them back. On a floor, a room too small for its items shows
how many it has instead, until zoomed in on.

## Zooming and panning

|      | Mouse                      | Touch            | Keyboard         |
| ---- | -------------------------- | ---------------- | ---------------- |
| Zoom | Ctrl or Cmd with the wheel | Pinch            | `+`, `-` and `0` |
| Pan  | Drag                       | Drag once zoomed | Arrow keys       |

The keys work while a room or item has focus. Moving focus to something out of
sight brings it into view.

## Development

Run `yarn start` in this package for a page of example plans, which needs no
backend. For the entity pages, also run `yarn start` in `packages/dev-backend`,
and open `/catalog/default/place/example-house`.
