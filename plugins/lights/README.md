# @beverts312/backstage-plugin-lights

One page with the smart home devices of all plugins in Backstage. Built on the
new frontend system.

The page is at `/devices`. It has the devices of each plugin that adds them, with their
controls. The [hue](../hue/README.md), [govee](../govee/README.md),
[kasa](../kasa/README.md) and [nest](../nest/README.md) plugins add theirs when they
are installed. There is no backend: each plugin keeps its own, with its own permissions.

## Grouping and filtering

Devices can be grouped by room, type or brand, or not at all. They can be filtered by
name, room, brand, type and state. With several values of one filter, any of them has to
match. The choices are in the URL, so a view can be bookmarked, such as
`/devices?groupBy=room&state=On`.

- **Room** is the room or outdoor place that the entity of the device is in, with the
  [places](../places/README.md) plugin. If the catalog doesn't say, it is the room in the
  Hue or Google Home app. Rooms of the same name are one room. If two buildings each have
  a "Hall", their names have the building too.
- **Type** is, for example, light, light group (a Hue room or zone), plug, power strip,
  switch, dimmer or thermostat. It is unknown for a Kasa device that hasn't answered yet.
- **State** is on, off or offline. A thermostat is on in any mode but off, and a power
  strip if any of its outlets is.
- **Name** also finds the outlets of a power strip.

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-lights
```

Apps that use package discovery (`app.packages: all`) pick up the plugin
automatically.

These plugins also have pages of their own. To have only this one:

```yaml
app:
  extensions:
    - page:hue: false
    - page:govee: false
    - page:kasa: false
    - page:nest: false
```

To leave out a brand, turn off its extension, such as `devices:govee: false`.

## Adding devices

Use the blueprint from [lights-react](../lights-react/README.md) in your plugin, with a
hook that has your devices:

```tsx
import {
  DevicesBlueprint,
  UseDevices,
} from '@beverts312/backstage-plugin-lights-react';

const devices = DevicesBlueprint.make({
  params: {
    brand: 'My brand',
    loader: () => import('./useMyListing').then(m => m.useMyListing),
  },
});

// In useMyListing.tsx
export const useMyListing: UseDevices = () => {
  const { sensors, error } = useMySensors();
  return useMemo(
    () => ({
      devices: sensors?.map(({ id, name, isOnline }) => ({
        id,
        name,
        type: 'sensor',
        state: isOnline ? 'on' : 'offline',
        entityRef: `resource:default/${id}`,
        controls: <MyReading id={id} />,
      })),
      notice: error && <MyError error={error} />,
    }),
    [sensors, error],
  );
};
```

The hook has to keep the states up to date, as the page filters by them, and return the
same object until something changes. The page shows the name, room and brand of each
device, and `controls` below them. It is loading until there are `devices` or a `notice`.
In apps without the lights plugin, the devices are not used.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md),
which has a fake Hue bridge, Govee and Nest accounts and Kasa devices, and
`yarn start` here. Sign in as Ada to control devices, and open `/devices`.
