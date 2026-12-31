# @beverts312/backstage-plugin-places

Floor plans for buildings, rooms and yards in the Backstage catalog.

![The floor plan of a house, with a list of its rooms and what is in them](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/places/docs/floor-plan.png)

**The Floor plans page**, at `/floor-plan` and in the sidebar, has the plans of your buildings.
With more than one, a switch above the plan chooses, and `?building=<name>` in the URL opens
one, or `?building=<namespace>/<name>` if it isn't in the default namespace. It does all that
the Floor plan tab does.

It also adds these to the entity pages of buildings, rooms and outdoor places, which
come from
[catalog-backend-module-places](../catalog-backend-module-places/README.md):

- **A card** on the overview. For a building: its address with a map link, its
  floors, how many rooms it has and their area. For a room: its building, floor
  and area.
- **A Floor plan tab**, with a list of everything in the place beside the plan.
  A building's has a switch for the floor, and `?floor=<id>` in the URL opens
  one.

**In 3D**, a floor with [heights](#measuring-heights) can be turned and looked into, and
all floors can be shown on top of each other. It comes first where there are heights, and
**2D** is a click away. [What is known of a floor](#3d) decides which views it has.

![The floors of a house and its back yard in 3D](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/places/docs/3d.png)

**Outdoor places**, such as a front or back yard, are beside the floors of their
building under **Outdoors**. They are drawn around its shape, and otherwise work
as rooms do. `?floor=outdoors` in the URL opens it. They aren't counted in the
building's rooms or area.

Everything that is in a place gets a **Located in** card, with its building, floor
and room, and the floor plan with it pointed out. It works for entities of any
kind, whether the place lists them or they have the
`places.beverts312.io/located-in` annotation.

Rooms that nobody measured show as **tiles**, below the plan or in place of it if
none are. A tile has everything the plan has of a room, except where it is.

Selecting a room of a building opens a **panel** in place of the list, with
everything in the room by type and a link to its page. `?room=<name>` in the URL
opens it. A room in another namespace than its building is
`?room=<namespace>/<name>`.

**Double-click** a room, or anything in it, on the plan to go to its page.

**Click** something in a room to open an overlay with its name, type and a link to its page.
Other plugins add live data and controls to it, in 2D and 3D:

| Plugin                                | In the overlay                                                       |
| ------------------------------------- | -------------------------------------------------------------------- |
| [hue](../hue/README.md)               | Power, brightness, color and temperature of a light                  |
| [smart-home](../smart-home/README.md) | The controls and readings of `Device` entities, such as Govee lights |
| [kasa](../kasa/README.md)             | A switch for each outlet, and the brightness of dimmers              |
| [smart-home](../smart-home/README.md) | Everything that a `Device` can do, whoever makes it                  |
| [ring](../ring/README.md)             | The last snapshot, and live video                                    |
| [nest](../nest/README.md)             | The readings, temperature, mode and eco of a thermostat              |
| [sensors](../sensors/README.md)       | All readings of a sensor                                             |
| [ubiquiti](../ubiquiti/README.md)     | The live status of a router, switch or access point                  |

It closes with Escape, or when the plan is used again. With the keyboard, Enter on something in
the 2D plan opens it. In the list, everything still links to its page.

Other plugins can add **layers** to the Floor plan tab: live data that shows on
its rooms and items, and in the list. With any installed, a switch above the plan
turns one on, and `?layer=<id>` in the URL opens it. The
[sensors plugin](../sensors/README.md#on-floor-plans) has some for temperature, humidity,
light and motion, and the [kasa plugin](../kasa/README.md#on-floor-plans) has one for what is switched on.
See [places-react](../places-react/README.md) for how to add one, a section to the
room panel, or controls to the overlay.

**Type** and **Vendor**, above the plan, choose which things show, in 2D, in 3D and in the
list. **Hide all** leaves only the rooms, and choosing a type or vendor then shows just that.
**Show all** brings everything back. The choice is in the URL, so it can be bookmarked, and
stays on another floor. The vendor is known for `Device` entities, Philips Hue, Nest, Kasa and Ubiquiti
devices, and for every `Device` that has a `spec.vendor`. For anything else, put it on the entity:

```yaml
metadata:
  annotations:
    places.beverts312.io/vendor: Samsung
```

**List**, above the plan, hides the list to give the plan the full width, and shows it
again. The browser remembers it.

**Full screen**, beside it, fills the screen with the plan, its list and the switches
for the floor, layer and view. Escape leaves it. Where the browser can't be full screen, such as
on an iPhone, it fills the window.

The list beside a plan also has what isn't on the plan. Something a place lists that isn't in
the catalog shows as such, and so does a room on a floor that its building
doesn't have.

"Open map" goes to Google Maps with the address. Nothing is sent there before
it is clicked.

## Installation

In the backend, install the module that adds buildings and rooms to the catalog,
as [its README](../catalog-backend-module-places/README.md#installation) says. It
also has to be allowed to read them from where you keep them.

Then, from your root directory, add this plugin to the app:

```sh
yarn --cwd packages/app add @beverts312/backstage-plugin-places
```

With `app.packages: all`, the app finds it. Otherwise add it to the `features`
of `createApp`:

```tsx
import placesPlugin from '@beverts312/backstage-plugin-places';

export default createApp({ features: [placesPlugin] });
```

> [!WARNING]
> Unless your permission policy says otherwise, everyone who can sign in can see
> every address and floor plan, and what is where. That includes the shape of a
> yard, and where its cameras are. Leave out what they shouldn't
> know. Everything but the names, owners and which room is in which building is
> optional.

Its extensions are `page:places`, `entity-card:places/overview`,
`entity-card:places/located-in`, `entity-card:places/set-place` and `entity-content:places/plan`, which can be configured or turned off under
`app.extensions`.

To open places on their floor plan instead of the overview, make both paths optional with
a `?`, the floor plan first. Other entities still open on their overview:

```yaml
app:
  extensions:
    - entity-content:places/plan:
        config:
          path: /plan?
    - entity-content:catalog/overview:
        config:
          path: /overview?
```

## Putting a device in a room

With [the backend](../places-backend/README.md), those who have `places.placement.write` can
choose the room of something on its page:

- A device that is in no place has a card **Located in** with the button **Set**. That is every
  `Device` of the [smart home](../smart-home/README.md) plugin, and resources such as a
  thermostat, light, router, switch or access point.
- Anything that is in a place has the button **Change** there. That also takes it out.

The room is changed in the repo of your catalog, and shows after a few seconds. Then it can be
[dragged to its spot](#things) on the plan.

To put many smart home devices in rooms at once, use
[their page](../smart-home/README.md#putting-devices-in-rooms).

To have both cards at the top of the page, list them before any other cards:

```yaml
app:
  extensions:
    - entity-card:places/set-place
    - entity-card:places/located-in
```

Without the backend, turn the first card off with `entity-card:places/set-place: false`. If
your permission policy allows what it doesn't know, the button would only give an error.

## Importing measurements

With [the backend](../places-backend/README.md#layouts), location and size are in its
database rather than in YAML. They have [an editor](#editing-the-plan), so they don't need to
be in YAML at all. What is there already can be imported.

Those who have `places.layout.write` then see **Import** above the floor plan of the
building. It copies the measurements of the building, its rooms and yards, and what is in
them, for each place that has none in the database.

After that, the YAML no longer changes them, and you can take these fields out of it:
`units`, `outline`, `openings`, `height`, `elevation`, `position`, `size` and `rotation`,
and the `floor` of what is in the building's own `contents`. Rooms and yards still need
their `floor`.

Without the backend, the YAML is all there is, and works as before.

## Editing the plan

Those who have `places.layout.write` see **Edit** above the floor plan of a building that has
a room or yard on a floor, and of a room or yard that is measured. It is in 2D. On a building,
choose between **Things**, **Rooms** (**Places** outdoors), and **Heights and units**.

### Things

- **Put something on the plan** by dragging it there from the list, or select it there and
  press **Put on the plan**.
- **Move** it by dragging. Near a wall, it goes on the wall.
- **Resize and turn** it by the two dots beside it. The size changes on all sides at once.
- **Type exact numbers** in the fields for what is selected, such as its height above the
  floor. Clear the width or depth to take away the size.
- **Undo and redo** with the buttons, or [by keyboard](#by-keyboard-and-touch).

### Rooms

Only on the plan of the building, where the other rooms are too:

- **Draw** a room that has no outline: select it in the list, and drag a rectangle or click
  its corners. Escape stops. It needs a `floor` in its YAML, and says so if it has none.
- **Move** a room by dragging it. What is in it, and its doors and windows, go with it.
- **Reshape** it by dragging a wall or corner. What is in it stays where it is on the floor.
  Doors and windows stay on their wall. If it goes, or gets too short for them, they are
  removed, and it says which.
- **Add a door or window** to a selected wall. Drag it along the wall, or select it to type
  its place and width, or to remove it. A door between two rooms only has to be in one.
- **Type exact numbers:** where it is and, for a rectangle, its width and depth. Select a wall
  for its length, or a corner for its position.
- **Add a corner** in the middle of a selected wall, or remove a selected one. Pulling out one
  half of a straight wall makes a step, such as for an L-shaped room.
- **Take off the plan** removes the outline, and the doors and windows. The room is a tile
  again.

Everything snaps to the corners and walls of other rooms, and else to a grid of 0.1 m or half
a foot. Hold Shift to turn that off.

You are warned about rooms that overlap and things that are outside their room, but can save
them. An outline with walls that cross can't be saved.

A room can have its own height, if it isn't that of its floor.

### Heights and units

- **Height and elevation** of each floor, as in [Measuring heights](#measuring-heights). They
  are what the 3D view needs.
- **Units** of the whole building. If anything is measured, it asks whether to convert the
  numbers, so that everything stays as big as it is, or to keep them, if only the unit was
  wrong.

### By keyboard and touch

Everything can be done without a mouse. Tab goes through the plan and the panel beside it, and
Enter selects. Then, on the plan or in the list:

| Key                 | Does                                                                        |
| ------------------- | --------------------------------------------------------------------------- |
| Arrow keys          | Move what is selected by 0.1 m or half a foot, or ten times that with Shift |
| Delete or Backspace | Take it off the plan, or remove the corner, door or window                  |
| Escape              | Cancel dragging or drawing, or select nothing                               |
| Ctrl or Cmd and Z   | Undo, or redo with Shift                                                    |

To draw without a pointer, type the numbers while drawing: a rectangle's position and size, or
one corner after another. Screen readers hear where things are after each change.

On a phone, tap something to select it, and then drag it. One finger on anything else moves the
plan or scrolls the page. Zoom in with two fingers or the buttons for small rooms.

### Saving

**Save** stores the changes on all floors at once, as one entry in the
[history](#history-and-files). **Cancel** drops them. Following a link or closing the tab with
unsaved changes asks first, but the browser's back button doesn't.

If someone else saved in the meantime, nothing is lost: **Get the new layout** puts your
changes on top of theirs. For something that both of you changed, yours wins. Only if one of
you changed the units, this isn't possible, and you have to start again.

Something can only be put in the place it is in. To move it to another room, use
[**Change** on its page](#putting-a-device-in-a-room). Rooms and floors are added in YAML.
Layers are off while editing.

Saving a place whose measurements are still in YAML [imports](#importing-measurements) that
place.

## History and files

**History**, above the floor plan of a building, lists every change of its layout, with who
made it. Choose one to see the plan as it was then, in 2D and 3D. Whoever can see the
building can see this.

- **Restore** makes that the layout of now. It needs `places.layout.write`, and can be undone
  the same way.
- **Export file** saves the layout that is shown as JSON: the building, its rooms and outdoor
  places, and where things are in them.
- **Import file** replaces the layouts of the places in such a file, and leaves the others as
  they are. The file has to be of the same building. It is saved as one change or, if there
  is a mistake in it, not at all. It needs `places.layout.write`.

Only the layout is in the history and the file. Which rooms there are, and what is in them,
is in the catalog.

## Your first building

This needs [the backend](../places-backend/README.md) and the permission `places.layout.write`,
to draw rooms in Backstage. Without the backend, see [Without the editor](#without-the-editor).

YAML says which buildings, floors and rooms there are, and what is in them. Put this in a
file that your catalog reads, such as `places/home.yaml`, with an owner that you have:

```yaml
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: home
  title: Home
spec:
  type: building
  owner: group:default/home
  floors:
    - id: ground
      title: Ground floor
---
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: home-office
  title: Office
spec:
  type: room
  owner: group:default/home
  parent: home
  floor: ground
  contents:
    - ref: resource:default/desk-lamp
```

Once the catalog has read it, open **Home** and its **Floor plan** tab. The office is a tile, as
nobody has measured it. The lamp shows as not in the catalog, unless you have one. If nothing
appears, look for a processing error, which names the field that is wrong.

Then draw it:

1. Press **Edit**. If you measure in feet, choose them under **Heights and units**.
2. Under **Rooms**, select **Office** and press **Draw a rectangle**. Drag it on the plan, or
   type its width and depth and press **Draw it**.
3. Select a wall, and press **Add a door** or **Add a window**. Drag it to where it is.
4. Under **Things**, select the lamp and press **Put on the plan**. Drag it to where it is.
5. Press **Save**.

[Editing the plan](#editing-the-plan) has everything else that you can do there.

### Measuring a room

1. Start with a room in a corner of the building, and draw the others from there. They snap to
   the rooms that are there already.
2. For a rectangular room, measure its width (left to right) and depth (top to bottom), and type
   them in the fields of the room.
3. For any other shape, draw it roughly by its corners. Then select each wall and type its
   length.
4. For a door or window, measure how wide it is and how far it is from a corner.
5. For things in the room, measure from its left and top walls to their middle.

Rooms that share a wall can share its line, so the thickness of walls can be left
out. A room that isn't drawn is fine: it shows as a tile, and not on the plan.

### Measuring heights

A floor with a height and at least one drawn room can be shown in 3D. Heights don't change
the 2D plan, and everything else works without them. Those of floors are under **Heights and
units**.

1. For the height of a floor, measure from the floor to the ceiling in most of its
   rooms. A room with another ceiling, such as one that is open to the roof, has its
   own height. For a sloped ceiling, use its highest point.
2. For the elevation of the floor above, measure from floor to floor, such as by
   adding up the steps of the stairs. It is the height below it and what is between
   the floors, which is often about 1 ft or 0.3 m. Without it, the floor is drawn right
   on top of the one below.
3. If there is a basement, give the ground floor the elevation 0, and the basement how
   far its floor is below that, such as -8.
4. For something that isn't on the floor, such as a thermostat or a ceiling light,
   measure from the floor to it, and type that when it is selected.

### Adding a yard

```yaml
apiVersion: places.beverts312.io/v1alpha1
kind: Place
metadata:
  name: home-back-yard
  title: Back yard
spec:
  type: outdoor
  owner: group:default/home
  parent: home
  floor: ground # that it is level with
```

Then draw it as a room, under **Outdoors** and **Places**. A yard can go all the way around the
building, which is drawn on top.

If the building lists something that is outdoors, such as a light, move its line
to the `contents` of the yard, without its `floor`. Then put it on the plan there.

### Putting things in it

There are two ways, for entities of any kind:

- **List it in the place's `contents`**, as above. Use this if you can't edit the entity,
  such as a generated one. [**Set** and **Change**](#putting-a-device-in-a-room) on its page do
  this for you.
- **Annotate the entity** with
  `places.beverts312.io/located-in: home-office`.

It is then in the list beside the plan, and you can put it on the plan in the editor.

### Without the editor

Without the backend, measurements can only be in YAML, in the fields that
[importing](#importing-measurements) lists. With the backend, they are only read until a place
has a layout, and don't belong in new files. They will be removed in a later breaking release.

```yaml
# In the building
units: ft # or m
floors:
  - { id: ground, title: Ground floor, height: 9 }
  - { id: upstairs, title: Upstairs, height: 8, elevation: 10 }
---
# In a room
floor: ground
outline: { x: 0, y: 0, width: 11, depth: 10 }
openings:
  - { type: door, from: [11, 3], to: [11, 6] }
  - { type: window, from: [3, 0], to: [8, 0] }
height: 12 # if it isn't as high as the rest of the floor
contents:
  - ref: resource:default/desk-lamp
    position: { x: 1.5, y: 3.5, z: 2.5 }
```

- One corner of the building is the zero point of all its floors and yards. `x` is how far right
  of it something is, and `y` how far down, when you look at it from above.
- Another shape gives each corner in order, going round the room:
  `outline: { points: [[0, 0], [11, 0], [11, 6], [7, 6], [7, 10], [0, 10]] }`.
- Doors and windows go from one end to the other, along a wall, also from the zero point.
- Things in a room or yard are measured from its own top left corner, to their middle.

Every field is in the [field reference](../places-common/README.md#fields), and
[the example house](../../packages/dev-backend/examples/places.yaml) uses most of
them.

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
- **`RoomTiles`** shows rooms without an outline as tiles.
- **`FloorPlanList`** has the same as a list, and also what has no outline or
  position, so can't be drawn. Show it with every plan.

For outdoor places, set `isOutdoor` on each and give `FloorPlan` the `building`
that they are around.

Give them all the same `layer` to show live data, as described in
[places-react](../places-react/README.md#data).

An item's icon depends on words in its `type`, such as `light`, `printer` or
`camera`, or on its kind if it is a component, system, user or group.

Items too close together to click are moved apart, with a line to where they
are. Zooming in puts them back. On a floor, a room too small for its items shows
how many it has instead, until zoomed in on.

## 3D

Which views there are depends on what is known of a floor:

| Known of the floor         | Views  |
| -------------------------- | ------ |
| Outlines, and its `height` | 3D, 2D |
| Outlines                   | 2D     |
| Neither                    | Tiles  |

- **`?view=3d` or `?view=2d`** in the URL opens one. Otherwise it is the last one
  chosen in the browser, or else 3D. The floor, room and layer
  stay the same.
- **All floors** has every floor that has a height on top of each other, with what is
  outdoors around them. What can't be shown is named below it. `?floor=all` in the URL
  opens it. It is there if at least two floors can be shown.
- **Outdoors** has the floor that a place is level with, so it needs the height of that.
- **A room's own page** has it in 3D if it or its floor has a height.
- **Layers** color the floors of rooms and the markers of items, on every floor in
  view. Values are left out where they would overlap or a floor is in front of them. The
  list has them all.
- **Without WebGL**, or if it stops working, 2D is shown and says why.

Walls can be seen through. Doors and windows all have the same usual height, as the
model doesn't say. Something with a `size` is a low box.

|      | Mouse                               | Touch                           |
| ---- | ----------------------------------- | ------------------------------- |
| Turn | Drag                                | Drag sideways, and then any way |
| Move | Drag with Shift or the right button | Drag with two fingers           |
| Zoom | Ctrl or Cmd with the wheel          | Pinch                           |

There are buttons for all of these too. One switches the arrows, and what dragging does,
from turning to moving. Screen readers and keyboards have the list beside it, which has
links to everything that is in 3D.

It is drawn with [three.js](https://threejs.org), which is only downloaded when 3D is
first shown: about 150 kB compressed, with the code of the view. It draws only when
something changes, and frees the graphics memory when it is closed.

## Zooming and panning in 2D

|      | Mouse                      | Touch            | Keyboard         |
| ---- | -------------------------- | ---------------- | ---------------- |
| Zoom | Ctrl or Cmd with the wheel | Pinch            | `+`, `-` and `0` |
| Pan  | Drag                       | Drag once zoomed | Arrow keys       |

The keys work while a room or item has focus. Moving focus to something out of
sight brings it into view.

## Development

Run `yarn start` in this package for a page of example plans, which needs no
backend, and `/large-building` for one in 3D with 50 rooms and 500 things. Its entity pages have two example layers and a room section. For the entity pages, also run `yarn start` in `packages/dev-backend`,
and open `/catalog/default/place/example-house`.

The e2e tests use the example house, and also run in CI. To run only them, from the
root directory:

```sh
E2E_ONLY=places yarn test:e2e --project=@beverts312/backstage-plugin-places
```
