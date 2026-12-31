---
'@beverts312/backstage-plugin-smart-home-backend-module-hue': minor
'@beverts312/backstage-plugin-catalog-backend-module-hue': minor
'@beverts312/backstage-plugin-hue-node': minor
'@beverts312/backstage-plugin-smart-home': patch
'@beverts312/backstage-plugin-smart-home-backend': patch
'@beverts312/backstage-plugin-places': patch
---

**BREAKING**: Philips Hue lights, plugs, rooms and zones are now devices of the smart home plugin.
`smart-home-backend-module-hue` connects them, and replaces `hue`, `hue-backend` and `hue-common`, which get
no more releases.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
  backend and `smart-home-backend-module-hue`, and remove the three old packages. The settings in
  `hue.bridges` and `hue.catalog` stay the same.
- They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
  themselves. Put the new ones in their rooms again: Hue's own rooms are suggested.
- `smart-home.light.control` is needed to control lights, rooms and zones, and `smart-home.switch.control` for
  smart plugs, instead of `hue.state.control`.
- Templates and agents use `smart-home:set-state` instead of `hue:set-state`.
- `HueEntityProvider` is now `createHueEntityProvider`, and `hue-node` has the types that were in
  `hue-common`. In it, a smart plug has the type `plug` instead of `light`.

While some devices of a vendor can't be reached, one that is missing no longer shows as unknown.
