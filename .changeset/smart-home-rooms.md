---
'@beverts312/backstage-plugin-smart-home': minor
'@beverts312/backstage-plugin-smart-home-backend': minor
'@beverts312/backstage-plugin-smart-home-common': minor
'@beverts312/backstage-plugin-places': minor
'@beverts312/backstage-plugin-places-backend': minor
'@beverts312/backstage-plugin-places-common': minor
'@beverts312/backstage-plugin-places-react': minor
'@beverts312/backstage-plugin-catalog-backend-module-govee': patch
---

Put many smart home devices in rooms at once, on `/smart-home`: select those that are in no room and choose
one, or accept what their vendors suggest. It is one commit in the repo of the catalog, with the new
`PUT /placements` of the places backend.

- Every `Device` that is in no place can be put in one on its page, whatever its type.
- `placesApiRef` and `PlacesClient` are now in `places-react`, with a dialog and hooks for other plugins.
  `places` still exports the first two.
- **BREAKING**: `PlacesApi.setPlace` is now `setPlaces`, which takes a list. Upgrade the places backend with
  the frontend.
