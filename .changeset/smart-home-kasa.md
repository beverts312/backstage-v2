---
'@beverts312/backstage-plugin-smart-home-backend-module-kasa': minor
'@beverts312/backstage-plugin-kasa-node': minor
'@beverts312/backstage-plugin-smart-home': patch
'@beverts312/backstage-plugin-smart-home-common': patch
'@beverts312/backstage-plugin-ubiquiti': minor
'@beverts312/backstage-plugin-ubiquiti-backend': minor
'@beverts312/backstage-plugin-ubiquiti-common': minor
'@beverts312/backstage-plugin-places': patch
'@beverts312/backstage-plugin-lights': patch
---

**BREAKING**: TP-Link Kasa devices are now devices of the smart home plugin. `smart-home-backend-module-kasa`
connects them, and replaces `kasa`, `kasa-backend` and `kasa-common`, which get no more releases.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
  backend and `smart-home-backend-module-kasa`, and remove the three old packages. `kasa.pollInterval`
  stays, but `kasa.admins` is no longer used.
- Change the entities by hand to the kind `Device`, as
  [kasa-node](https://github.com/beverts312/backstage-v2/blob/main/plugins/kasa-node/README.md#from-the-old-kasa-plugin)
  says, and allow that kind in the folders they are in. `spec.protected` replaces the annotation
  `kasa.beverts312.io/protected`, and a `Device` that still has that is refused.
- `smart-home.switch.control` is needed to switch them, and `smart-home.light.control` for dimmers,
  instead of `kasa.state.control`.
- Templates and agents use `smart-home:set-state` instead of `kasa:set-state`, with `on` and `outlet` in
  `switch`, or `on` and `brightness` in `light` for dimmers.
- The layer for floor plans is gone. The overlay of a device has its controls.
- The import of UniFi clients takes `kasaType` instead of `isKasaDevice`, and writes a `Device`.
