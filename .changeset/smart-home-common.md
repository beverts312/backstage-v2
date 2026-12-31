---
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-lights-common': patch
'@beverts312/backstage-plugin-sensors-common': patch
---

Add `smart-home-common`, with a catalog kind `Device` for smart home devices of any vendor. It has
the entity schema, the state and changes of lights, switches, thermostats, sensors and cameras, and
permissions for each of these. `lights-common` and `sensors-common` now get their types from it,
and still export them.
