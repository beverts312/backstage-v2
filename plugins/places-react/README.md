# places-react

Lets a plugin put things [in places](#putting-things-in-places), and show live data on the floor plans of the
[places plugin](../places/README.md), as a **layer** that users switch on.

A layer says what to show of each room and item, and not how. The plan and the
list beside it both show the same data, in 2D and 3D, and the layer has nothing to draw.

## Adding a layer

```sh
yarn --cwd plugins/my-plugin add @beverts312/backstage-plugin-places-react
```

```tsx
// src/plugin.tsx
import { PlanLayerBlueprint } from '@beverts312/backstage-plugin-places-react';

const windowsLayer = PlanLayerBlueprint.make({
  name: 'windows',
  params: {
    title: 'Windows',
    loader: () => import('./useWindowsLayer').then(m => m.useWindowsLayer),
  },
});

export default createFrontendPlugin({
  pluginId: 'my-plugin',
  extensions: [windowsLayer],
});
```

```ts
// src/useWindowsLayer.ts
export const useWindowsLayer: UsePlanLayer = ({ rooms }) => {
  const api = useApi(windowsApiRef);
  const { value, loading, error } = useAsync(
    () => api.countOpen(rooms.map(({ ref }) => ref)),
    [api, rooms],
  );
  return {
    rooms: Object.fromEntries(
      Object.entries(value ?? {}).map(([ref, count]) => [
        ref,
        {
          value: `${count} open`,
          description: `${count} open windows`,
          tone: count ? 'warning' : 'success',
        },
      ]),
    ),
    tones: { success: 'All closed', warning: 'Open' },
    isLoading: loading,
    error,
  };
};
```

An item has the `annotations` of its entity, which say whether it is one of yours, and its `measures` if it is a
sensor. The
hook only runs while its layer is on. It gets the rooms, or outdoor places,
and items on show,
which stay the same arrays until something else is. Whenever it returns
something new, the plan follows, and keeps its zoom, focus and 3D view. If it throws, the
error shows above the plan, which still works.

The layer's ID in the URL is `<plugin ID>/<name>`, as in
`?layer=my-plugin/windows`. Its extension is `plan-layer:my-plugin/windows`, whose
`title` can be changed under `app.extensions`.

If it is only about some items, give the layer a `filter`, as for
[controls](#adding-controls-to-the-overlay-of-an-item). It is then only in the switch of buildings and rooms
that have one.

If not everyone may see the data, give the layer a `permission`. It is then only in the
switch for users who have it. Your backend has to check it too.

## Adding a section to the room panel

Selecting a room on the plan of a building opens a panel about it. A section is
shown there first, whichever layer is on:

```tsx
import { RoomSectionBlueprint } from '@beverts312/backstage-plugin-places-react';

const windowsSection = RoomSectionBlueprint.make({
  name: 'windows',
  params: {
    loader: () => import('./WindowsSection').then(m => m.WindowsSection),
  },
});
```

```tsx
export function WindowsSection({ room }: RoomSectionProps) {
  const windows = useWindows(room.ref);
  return windows.length ? (
    <div>
      <Text as="h4" weight="bold">
        Windows
      </Text>
      …
    </div>
  ) : null;
}
```

It gets the room and what is in it. Return `null` for rooms there is nothing to
say of. If it throws, the rest of the panel still works.

## Adding controls to the overlay of an item

Clicking something on a plan opens an overlay with its name and a link to its page. Add
controls or live data to it, for the items that are yours:

```tsx
import { ItemControlsBlueprint } from '@beverts312/backstage-plugin-places-react';

const windowControls = ItemControlsBlueprint.make({
  name: 'controls',
  params: {
    filter: item => item.annotations?.['my-plugin/window-id'] !== undefined,
    permission: windowReadPermission,
    loader: () => import('./WindowControls').then(m => m.WindowControls),
  },
});
```

```tsx
export function WindowControls({ item }: ItemControlsProps) {
  const id = item.annotations?.['my-plugin/window-id'];
  return id ? <OpenAndClose id={id} /> : null;
}
```

It is rendered when the overlay opens, and not for a double click, which goes to the page.
If several plugins have something for an item, all of it shows. The `permission` is optional,
and only for show: your backend has to check it too. If it throws, the rest of the overlay
still works.

## Putting things in places

`useSetPlaces` puts one or more entities in a place, in one commit, and waits until the catalog
shows it. `SetPlaceDialog` lets the user choose the place:

```tsx
const canSetPlaces = useCanSetPlaces();
const placing = useSetPlaces(() => {
  setIsOpen(false);
  reload();
});

{
  isOpen && (
    <SetPlaceDialog
      things={[{ entityRef, title: 'Lamp', placeRefs: [] }]}
      placing={placing}
      onClose={() => setIsOpen(false)}
    />
  );
}
```

`useCanSetPlaces` is false without the permission `places.placement.write`, and without the places
plugin or its backend, so yours works without them. `placesApiRef` is the API behind it.

## Data

| Field       |                                                                                                                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rooms`     | What to show of rooms, by entity ref. Leave out those there is nothing to say of.                                                                                                        |
| `items`     | The same for what is in them.                                                                                                                                                            |
| `scale`     | For amounts: what the ends of the color scale stand for, and whether it is `sequential` or `diverging`, as for hot and cold. If the levels aren't in proportion, also give the `middle`. |
| `tones`     | For states: what each color means, such as `{ danger: 'Offline' }`.                                                                                                                      |
| `isLoading` | Says so above the plan.                                                                                                                                                                  |
| `error`     | Shows above the plan, with whatever data there still is.                                                                                                                                 |

Each room or item has:

| Field         |                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `description` | Required. In the list and for screen readers, so it has to make sense without the color.        |
| `value`       | A few characters to write on the plan. It is left out where there is no space, never shortened. |
| `level`       | Its place on the `scale`, from 0 to 1.                                                          |
| `tone`        | `neutral`, `info`, `success`, `warning` or `danger`. It wins over `level`.                      |

Give anything with a color a `value` too if you can, as not everyone can tell
colors apart.
