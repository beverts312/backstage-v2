---
'@beverts312/backstage-plugin-catalog-backend-module-places': minor
'@beverts312/backstage-plugin-places': minor
'@beverts312/backstage-plugin-places-backend': minor
'@beverts312/backstage-plugin-places-common': minor
'@beverts312/backstage-plugin-places-react': minor
---

**BREAKING**: Location and size are no longer read from the YAML of a `Place`. They are only in the places backend, so floor plans need it. **Import** is gone too.

**Before you upgrade:**

1. Install `@beverts312/backstage-plugin-places-backend`, if you don't have it.
2. As someone with `places.layout.write`, open the floor plan of each building and press **Import**, if it is there. It is gone once everything is imported.

Then every floor plan stays as it is. Without it, rooms and yards that weren't imported show as tiles, without doors, windows, heights or the positions of things, and the units are `m`. Nothing in your YAML is changed, so you can go back to the version before, import, and upgrade again.

These fields are now ignored: `units`, `outline`, `openings`, `height`, `elevation`, `position`, `size` and `rotation`, and the `floor` of what is in a building's own `contents`. Rooms and outdoor places keep their `floor`. A place that still has ignored fields stays in the catalog, and the backend logs a warning that names them, so you can remove them afterwards.

The import doesn't copy the `floor` of something in a building's own `contents` that has no position, size or rotation. It is then listed as on no floor, until you put it on the plan in the editor.

In `places-common`, `getSpecLayout` is gone, `getPlaceSpec` returns no measurements, and `getIgnoredFields` is new. `PlacesProcessor` takes a logger. Update all of these packages together.
