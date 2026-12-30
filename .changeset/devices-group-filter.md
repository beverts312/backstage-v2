---
'@beverts312/backstage-plugin-lights': minor
'@beverts312/backstage-plugin-lights-react': minor
'@beverts312/backstage-plugin-hue': minor
'@beverts312/backstage-plugin-govee': minor
'@beverts312/backstage-plugin-kasa': minor
'@beverts312/backstage-plugin-nest': minor
---

The devices page can group devices by room, type or brand, and filter them by name, room, brand,
type and state.

**Breaking:** `LightsSectionBlueprint` is replaced by `DevicesBlueprint`, which takes a hook with
the devices instead of a component. The extensions of the plugins are now called `devices:hue`
instead of `lights-section:hue`, and so on. Update all of these plugins together.
