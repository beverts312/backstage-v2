---
'@beverts312/backstage-plugin-smart-home-backend': minor
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-smart-home-node': minor
---

Add `smart-home-backend`, one API to see and control the devices of every vendor. It has permissions and
audit events for each capability, live updates, snapshots and live video of cameras, and the actions
`smart-home:get-state` and `smart-home:set-state`. Vendors connect to it with a `DeviceProvider`, by
the extension point in `smart-home-node`. `smart-home-common` has the client.
