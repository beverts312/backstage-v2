---
'@beverts312/backstage-plugin-lights-common': minor
'@beverts312/backstage-plugin-lights-react': minor
'@beverts312/backstage-plugin-hue': patch
'@beverts312/backstage-plugin-hue-common': patch
'@beverts312/backstage-plugin-hue-node': patch
---

Add `lights-common` and `lights-react`, with the light state, validation and
controls of the Hue plugin, so that other light plugins can use them. The Hue
plugin now uses them too, and works as before.
