---
'@beverts312/backstage-plugin-hue-common': minor
'@beverts312/backstage-plugin-hue-node': minor
---

Add Philips Hue libraries. `hue-node` gives backend plugins a `hueServiceRef`
service that lists the devices, rooms and zones of the bridges in
`hue.bridges`, reads and changes their state, and tells about changes made
elsewhere, over one verified and rate-limited connection to each bridge. Its
`testUtils` export has a fake bridge. `hue-common` has the types, validation and
color conversion.
