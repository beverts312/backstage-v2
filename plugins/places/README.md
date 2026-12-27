# @beverts312/backstage-plugin-places

Floor plans for buildings and rooms in the Backstage catalog.

![The floor plan of a house, with a list of its rooms and what is in them](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/places/docs/floor-plan.png)

So far this has the components that draw plans. Pages for `Place` entities are
still to come. The entities themselves come from
[catalog-backend-module-places](../catalog-backend-module-places/README.md).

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
are. Zooming in puts them back.

## Zooming and panning

|      | Mouse                      | Touch            | Keyboard         |
| ---- | -------------------------- | ---------------- | ---------------- |
| Zoom | Ctrl or Cmd with the wheel | Pinch            | `+`, `-` and `0` |
| Pan  | Drag                       | Drag once zoomed | Arrow keys       |

The keys work while a room or item has focus. Moving focus to something out of
sight brings it into view.

## Development

Run `yarn start` in this package for a page of example plans. It needs no
backend.
