# @beverts312/backstage-plugin-smart-home

One page with the smart home devices of every vendor in Backstage, and their controls on
entity pages and floor plans. Built on the new frontend system.

It shows the `Device` entities of the catalog, with their state from the
[smart home backend](../smart-home-backend/README.md#vendors). Vendors are connected there, so a new
one needs nothing here. These are Philips Hue, Nest, Govee, TP-Link Kasa,
Ring and UniFi Protect.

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

**Needs attention** shows only devices that are offline, have 20% battery or less, or that someone opened or
moved in the last 24 hours, as far as you may see that. The number on it is how many there are, and `/smart-home?attention=true`
is the same as a link. A device whose vendor can't be reached isn't counted, as nothing is known of it.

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

Every `Device` has a card with its controls, its model and ID, and its Bluetooth MAC address if that is known.
That of a bridge or recorder also has the devices that are connected through it. What is from the catalog is
shown to everyone who can read it, also without the permission to see the state. With the places plugin, clicking a device on a floor plan
also shows them.

What there is depends on what the device can do and what the user may see. See
[smart-home-react](../smart-home-react/README.md), which has the controls, and the settings for the
temperature unit and live video.

## Sensors

![The readings of a sensor on its entity page](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/smart-home/docs/sensor-card.png)

- **"Stale"** means that a reading is older than the backend's
  [`smartHome.staleAfter`](../smart-home-backend/README.md#permissions), so it no longer says how it is now.
- **If the sensor can't be reached**, it says so and shows the last readings.
- **Doors and windows** are open or closed, and since when. **This isn't an alarm:** don't rely on it to
  notice a water leak.

**Motion shows whether someone is home**, and light can too. So think of who can sign in to your Backstage
before you let them see readings. Users with `smart-home.sensor.read` do. Everyone else who can read the
catalog sees which sensors there are and where, but no readings, and no layers on the floor plan. The
[backend's README](../smart-home-backend/README.md#permissions) has more on this.

### On floor plans

With the [places](../places/README.md) plugin, the floor plan of a building or room has a layer each for
temperature, humidity, light, motion, open doors and windows, and leaks, for users who may see readings. Only
those are there that something in the building measures. Their colors and values are live, also for rooms that
nobody measured.

![The temperature layer on a floor plan, with the readings of a room](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/smart-home/docs/sensor-plan.png)

The layers are the same in 3D, and with **All floors** they show on every floor at once.
[What is known of a floor](../places/README.md#3d) decides whether it is in 3D, 2D or tiles, and each has
the same readings.

![The temperatures of a house and its back yard in 3D](https://raw.githubusercontent.com/beverts312/backstage-v2/main/plugins/smart-home/docs/sensor-plan-3d.png)

- **A room** has the mean of its sensors, or motion if any of them detects it. Stale readings are left out.
- **A room with only stale readings** is gray and says so. **One without a sensor** for that measure has no
  color or value.
- **A yard** works as a room does. A sensor that is in a building but in no room shows its own reading, and
  counts for no room.
- **A color means the same on every floor and day.** Most of a scale is for what is usual indoors, so that
  rooms differ, and its ends are for outdoors. The legend says what the middle is.
- **Motion** is now, in the last 15 minutes, or not.
- **Doors and windows** of a room are open if any is, with how many. **A leak** is one at any of its sensors.
- **A room is only closed or dry if that is known of all its sensors.** If one is stale or can't be read, the room
  is gray, and says so.

Selecting a room opens a panel that also has all of these, and what each sensor behind them says.

To open a plan with a layer, link to
`/catalog/default/place/<building>/plan?layer=smart-home/temperature`.

## Installation

Set up the [backend](../smart-home-backend/README.md#install) first.

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-smart-home
```

Apps that use package discovery (`app.packages: all`) pick up the plugin
automatically.

| Extension                           |                                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `page:smart-home`                   | The page                                                                               |
| `entity-card:smart-home/controls`   | Controls on entity page                                                                |
| `item-controls:smart-home/controls` | Controls on floor plans                                                                |
| `plan-layer:smart-home/…`           | Layers on floor plans: `temperature`, `humidity`, `light`, `motion`, `contact`, `leak` |
| `room-section:smart-home/readings`  | Readings in the panel of a room                                                        |
| `api:smart-home`                    | `smartHomeApiRef`                                                                      |

## Switching from the old plugins

This plugin replaces those for lights, sensors, Hue, Govee, Nest and Kasa, and the devices of Ring. Nothing is
converted: devices are imported again, and get new entity refs, such as `device:default/…` instead of
`resource:default/…`.

1. **Replace the packages.** Remove `lights*`, `sensors*`, and `<vendor>`, `<vendor>-backend` and
   `<vendor>-common` of Hue, Govee, Nest and Kasa. Install this plugin, its backend and
   [the modules of your vendors](../smart-home-backend/README.md#vendors). How the vendors are connected
   stays the same.
2. **Set who may do what.** The lists of the old plugins, such as `kasa.admins`, `ring.readers` and
   `sensors.readers`, are no longer used. Give your policy a rule for
   [the new permissions](../smart-home-backend/README.md#permissions), and set `smartHome.admins` and
   `smartHome.access`. They are for all vendors, so who may control Hue lights also may Govee's.
3. **Allow the kind `Device`** in the `rules` of the catalog locations that have devices.
4. **Change the entities that you wrote by hand**: all of [Kasa](../kasa-node/README.md#from-the-old-kasa-plugin),
   and sensors. Those of the other vendors replace themselves when the catalog next reads them.
5. **[Put the devices in rooms](#putting-devices-in-rooms)** and on the floor plans again, and take the old
   refs out of the `contents` of your places.
6. **Change templates, agents and links.** `smart-home:set-state` replaces `hue:set-state` and the like. Links
   to a floor plan with a layer have `?layer=smart-home/temperature`.

### Old pages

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
which has fake devices of two made-up vendors, fake sensors, a fake Hue bridge, fake Kasa devices, and fake Nest and Govee accounts, and then here. Open `/smart-home`.

The e2e tests start both on ports of their own:

```sh
E2E_ONLY=smart-home yarn test:e2e --project=@beverts312/backstage-plugin-smart-home
```
