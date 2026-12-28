---
'@beverts312/backstage-plugin-places-react': minor
'@beverts312/backstage-plugin-places': minor
---

Add `places-react`, with `PlanLayerBlueprint`, so that other plugins can show
live data on floor plans. With any layer installed, the Floor plan tab has a
switch for them, and `?layer=<id>` in the URL opens one. `FloorPlan` and
`FloorPlanList` take the data as `layer`.
