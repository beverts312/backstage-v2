---
'@beverts312/backstage-plugin-kasa-common': minor
'@beverts312/backstage-plugin-kasa-node': minor
---

Add Kasa libraries. `kasa-node` gives backend plugins a `kasaServiceRef` service
that lists TP-Link Kasa plugs, power strips, wall switches and dimmers, reads
their state, and switches them over the local network. Devices can be protected
in config, so that they are never switched. `kasa-common` has the types,
validation and entity helpers.
