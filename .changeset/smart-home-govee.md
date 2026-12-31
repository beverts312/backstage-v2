---
'@beverts312/backstage-plugin-smart-home-backend-module-govee': minor
'@beverts312/backstage-plugin-catalog-backend-module-govee': minor
'@beverts312/backstage-plugin-govee-node': minor
'@beverts312/backstage-plugin-smart-home': minor
'@beverts312/backstage-plugin-smart-home-backend': minor
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-smart-home-node': minor
'@beverts312/backstage-plugin-places': patch
---

**BREAKING**: Govee lights are now devices of the smart home plugin. `smart-home-backend-module-govee`
connects them, and replaces `govee`, `govee-backend` and `govee-common`, which get no more releases.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
  backend and `smart-home-backend-module-govee`, and remove the three old packages. The settings in
  `govee` stay the same.
- Lights are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go
  away by themselves. Put the new ones in their rooms again.
- `smart-home.light.control` is needed to control them, instead of `govee.state.control`.
- Templates and agents use `smart-home:set-state` instead of `govee:set-state`.
- `GoveeEntityProvider` is now `createGoveeEntityProvider`.

The page of a device shows its ID, and its Bluetooth MAC address if that is known. A `DeviceProvider` can
say why a single device has no state, and `readDeviceCatalogConfig` takes a default frequency.
