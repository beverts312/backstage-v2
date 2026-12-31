---
'@beverts312/backstage-plugin-smart-home-backend-module-ring': minor
'@beverts312/backstage-plugin-catalog-backend-module-ring': minor
'@beverts312/backstage-plugin-ring': minor
'@beverts312/backstage-plugin-ring-backend': minor
'@beverts312/backstage-plugin-ring-common': minor
'@beverts312/backstage-plugin-ring-node': minor
'@beverts312/backstage-plugin-sensors-backend-module-ring': patch
'@beverts312/backstage-plugin-smart-home-node': patch
'@beverts312/backstage-plugin-smart-home': patch
'@beverts312/backstage-plugin-places': patch
---

**BREAKING**: Ring doorbells and cameras are now devices of the smart home plugin. `smart-home-backend-module-ring`
connects them. The Ring plugins stay, for the account, events and exports.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its backend and
  `smart-home-backend-module-ring`. The linked account stays.
- They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by themselves.
  Put the new ones in their rooms again.
- `smart-home.camera.read` replaces `ring.event.read`, and `smart-home.camera.view` replaces `ring.media.read`. In the
  policy, `smartHome.admins` and `smartHome.access.camera` replace `ring.readers`, and `ring.admins` only export and
  link the account. To export also takes `smart-home.camera.read`.
- The last snapshot and live video are in the smart home API, and `smartHome.live.stunServers` replaces
  `ring.live.stunServers`. The snapshot on a floor plan is only shown on request. The Ring API still has the snapshots
  of events, with `at`.
- The list of devices on `/ring` is on the smart home page.
- `RingEntityProvider` is now `createRingEntityProvider`, and `isRingDevice` and `getRingDeviceId` are for a `Device`.
