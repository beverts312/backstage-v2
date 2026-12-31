---
'@beverts312/backstage-plugin-smart-home-react': minor
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-sensors-common': patch
---

Add `smart-home-react`, with controls for the devices of every vendor. `DeviceControls` shows what a
device can do and the user may see: lights, switches with outlets, thermostats, sensor readings and
cameras with live video. `useDevice` has the live state, for controls of your own. `formatReading` and
the temperature conversions are now in `smart-home-common`, and `sensors-common` still exports them.
