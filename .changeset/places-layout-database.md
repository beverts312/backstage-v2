---
'@beverts312/backstage-plugin-places': minor
'@beverts312/backstage-plugin-places-backend': minor
'@beverts312/backstage-plugin-places-common': minor
---

Keep where places and things are, and how big they are, in the database of the places
backend instead of in entity YAML. **Import** on a building's floor plan copies what is in
YAML, for those with the new permission `places.layout.write`. Measurements in YAML are
deprecated, and only used for places without a layout in the database.

The places backend now needs a database. `PlacesApi` has `getLayouts` and `saveLayouts`,
so an implementation of your own needs them too.
