---
'@beverts312/backstage-plugin-kasa-common': minor
'@beverts312/backstage-plugin-kasa-node': minor
---

Add Kasa libraries. `kasa-node` has `createKasaService`, which reads the state of
TP-Link Kasa plugs, power strips, wall switches and dimmers, and switches them
over the local network. It is told which devices there are, and which are protected,
so that they are never switched. `kasa-common` has the types, validation and
annotations.
