---
'@beverts312/backstage-plugin-hue': minor
---

Add a page at `/hue` with all lights by room. `HueApi` has a new
`listResources` method, and resources asked for at the same time are fetched
with one request. Changes made while a page opens are no longer missed.
