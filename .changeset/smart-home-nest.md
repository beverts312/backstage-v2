---
'@beverts312/backstage-plugin-smart-home-backend-module-nest': minor
'@beverts312/backstage-plugin-catalog-backend-module-nest': minor
'@beverts312/backstage-plugin-nest-node': minor
'@beverts312/backstage-plugin-sensors-backend-module-nest': patch
'@beverts312/backstage-plugin-smart-home': patch
'@beverts312/backstage-plugin-smart-home-backend': minor
'@beverts312/backstage-plugin-places': patch
---

**BREAKING**: Nest thermostats are now devices of the smart home plugin. `smart-home-backend-module-nest`
connects them, and replaces `nest`, `nest-backend` and `nest-common`, which get no more releases.

- Install [smart-home](https://github.com/beverts312/backstage-v2/tree/main/plugins/smart-home), its
  backend and `smart-home-backend-module-nest`, and remove the three old packages. The settings in
  `nest` stay the same, but `nest.admins` is no longer used.
- They are entities of kind `Device` instead of `Resource`, so their refs change. The old ones go away by
  themselves. Put the new ones in their rooms again: the rooms in the Google Home app are suggested.
- `smart-home.thermostat.control` is needed to control them, instead of `nest.state.control`. What they
  measure is also a sensor, with `smart-home.sensor.read`.
- Templates and agents use `smart-home:set-state` instead of `nest:set-state`, with the same inputs in
  `thermostat`.
- `NestEntityProvider` is now `createNestEntityProvider`, and `nest-node` has the types that were in
  `nest-common`.

The action `smart-home:set-state` takes one `temperature` for a thermostat that only heats or cools, or
`heat` and `cool`, with their `unit`, instead of `heatCelsius` and `coolCelsius`.
