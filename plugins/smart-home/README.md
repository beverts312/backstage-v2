# @beverts312/backstage-plugin-smart-home

One page with the smart home devices of every vendor in Backstage, and their controls on
entity pages and floor plans. Built on the new frontend system.

It shows the `Device` entities of the catalog, with their state from the
[smart home backend](../smart-home-backend/README.md#vendors). Vendors are connected there, so a new
one needs nothing here. So far that is Govee. The others follow in
[#561](https://github.com/beverts312/backstage-v2/issues/561): until then, the devices of Hue, Kasa
and Nest are on the page of the [lights](../lights/README.md) plugin.

## The page

`/smart-home` has all devices, by room. They can also be grouped by type, vendor or state, or not at
all, and filtered by each of these and by name. With several values of one filter, any of them has to
match. The choices are in the URL, so a view can be bookmarked, such as
`/smart-home?groupBy=type&state=On`.

- **Room** is the room or outdoor place that the device is in, with the
  [places](../places/README.md) plugin. If two buildings each have a "Hall", their names have the
  building too.
- **Type** and **vendor** are those of the entity.
- **State** is on, off or offline. A thermostat is on in any mode but off, and a power strip if any of its
  outlets is. What can't be on or off, such as a sensor, is online. If the state isn't known, or the
  user may not see it, it is unknown, and the device says why.
- **Name** also finds the outlets of a power strip.

If a vendor can't be reached or isn't set up, that is above the devices.

## Entity pages and floor plans

Every `Device` has a card with its controls, its ID, and its Bluetooth MAC address if that is known. With the places plugin, clicking a device on a floor plan
also shows them.

What there is depends on what the device can do and what the user may see. See
[smart-home-react](../smart-home-react/README.md), which has the controls, and the settings for the
temperature unit and live video.

## Installation

Set up the [backend](../smart-home-backend/README.md#install) first.

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-smart-home
```

Apps that use package discovery (`app.packages: all`) pick up the plugin
automatically.

| Extension                           |                         |
| ----------------------------------- | ----------------------- |
| `page:smart-home`                   | The page                |
| `entity-card:smart-home/controls`   | Controls on entity page |
| `item-controls:smart-home/controls` | Controls on floor plans |
| `api:smart-home`                    | `smartHomeApiRef`       |

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-smart-home-devices),
which has fake devices of two made-up vendors and a fake Govee account, and then here. Open `/smart-home`.

The e2e tests start both on ports of their own:

```sh
E2E_ONLY=smart-home yarn test:e2e --project=@beverts312/backstage-plugin-smart-home
```
