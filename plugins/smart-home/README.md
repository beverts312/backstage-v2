# @beverts312/backstage-plugin-smart-home

One page with the smart home devices of every vendor in Backstage, and their controls on
entity pages and floor plans. Built on the new frontend system.

It shows the `Device` entities of the catalog, with their state from the
[smart home backend](../smart-home-backend/README.md#vendors). Vendors are connected there, so a new
one needs nothing here. So far these are Philips Hue, Nest, Govee and TP-Link Kasa. Ring follows in
[#561](https://github.com/beverts312/backstage-v2/issues/561).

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

## Putting devices in rooms

Those who have `places.placement.write` can put devices in rooms and outdoor places here, with the
places plugin and [its backend](../places-backend/README.md). If any are in no room, **Set rooms** above
the devices shows only those:

- **Several at once:** select them, and then **Set room of … selected**. That is one commit in the repo of
  the catalog.
- **One:** **Set room** on the device.
- **As the vendor says:** if a vendor tells the room of a device, and exactly one room or outdoor place
  has that title, it is suggested, unless the device is in a place already. **Accept all** puts each device in the one suggested for it. Nothing is
  put anywhere before that.

If one of them can't be, it says which and why, and none is. The devices are in their rooms once the
catalog has read the commit, which takes a few seconds. After that, they can be
[dragged to their spot](../places/README.md#things) on the floor plan.

Bridges and light groups hardly need a room, so they are in a group of their own. They can still be put
in one on their entity page.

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

## From the pages of the old plugins

The plugins for lights, Hue, Govee, Nest and Kasa had pages of their own. To make old links lead here, with the
devices they were for, add redirects to the app config:

```yaml
app:
  extensions:
    - app/routes:
        config:
          redirects:
            - from: /devices
              to: /smart-home
            - from: /lights
              to: /smart-home?type=Light&type=Light+group&type=Dimmer
            - from: /hue
              to: /smart-home?vendor=Philips+Hue
            - from: /govee
              to: /smart-home?vendor=Govee
            - from: /nest
              to: /smart-home?vendor=Nest
            - from: /kasa
              to: /smart-home?vendor=Kasa
```

`/devices` keeps the query of the link, as most of its filters have the same names here.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-smart-home-devices),
which has fake devices of two made-up vendors, a fake Hue bridge, fake Kasa devices, and fake Nest and Govee accounts, and then here. Open `/smart-home`.

The e2e tests start both on ports of their own:

```sh
E2E_ONLY=smart-home yarn test:e2e --project=@beverts312/backstage-plugin-smart-home
```
