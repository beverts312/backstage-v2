---
'@beverts312/backstage-plugin-places-common': minor
'@beverts312/backstage-plugin-catalog-backend-module-places': minor
'@beverts312/backstage-plugin-places': minor
'@beverts312/backstage-plugin-ubiquiti': patch
---

Add outdoor places, such as a front or back yard: a `Place` with
`spec.type: outdoor` and a building as its parent. They work as rooms do, without
walls, and show under **Outdoors** beside the floors of the building. The UniFi
client import can put clients in one, and names its building.

`PlaceSpec` in `places-common` now includes `OutdoorSpec`, so code that takes
anything but a building for a room has to check for it.
