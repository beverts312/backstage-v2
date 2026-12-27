# hue-common

Shared contract for the Philips Hue plugins.

- **Types**: `HueEvent`, `HueResource` (a bridge, light, accessory, room or zone),
  `HueState`, `HueStateChange` and `HueCapabilities`.
- **`normalizeHueStateChange`**: checks a change. Setting a brightness, color
  or temperature turns a light on, and turning it off ignores the rest.
- **Entities**: the annotations that link a catalog entity to a light, room or
  zone, with `getHueTarget` and `isHueControllable`.
- **Permissions**: `hue.state.read` and `hue.state.control`, both basic
  permissions, and `huePermissions`.
- **Color conversion**: `hexToXy` and `xyToHex` between `#rrggbb` and the CIE
  xy colors Hue uses, and `kelvinToMirek` and `mirekToKelvin`.
- **API client**: `DefaultApiClient`, generated from the spec in
  [hue-backend](../hue-backend/README.md). Run `yarn generate` there after
  changing it.

A color only sets hue and saturation. `#800000` and `#ff0000` are the same red;
how bright it is comes from `brightness`.

To read and control lights from a backend plugin, see
[hue-node](../hue-node/README.md).
