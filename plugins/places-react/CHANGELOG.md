# @beverts312/backstage-plugin-places-react

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [#382](https://github.com/beverts312/backstage-v2/pull/382) [`5440b78`](https://github.com/beverts312/backstage-v2/commit/5440b785d14453d23b68a05a5ee69dab0c9376ac) Thanks [@beverts312](https://github.com/beverts312)! - A plan layer can have a `permission`, without which it isn't in the switch. Its items have the `annotations` of their entities, and its scale can say what its `middle` is.

- [#339](https://github.com/beverts312/backstage-v2/pull/339) [`ba54aa7`](https://github.com/beverts312/backstage-v2/commit/ba54aa763fac517056fe721704ad9381b3e63161) Thanks [@beverts312](https://github.com/beverts312)! - Add `places-react`, with `PlanLayerBlueprint`, so that other plugins can show
  live data on floor plans. With any layer installed, the Floor plan tab has a
  switch for them, and `?layer=<id>` in the URL opens one. `FloorPlan` and
  `FloorPlanList` take the data as `layer`.

- [#341](https://github.com/beverts312/backstage-v2/pull/341) [`6cd004b`](https://github.com/beverts312/backstage-v2/commit/6cd004b0c3d448100c7bc8438d3404849dbe72fd) Thanks [@beverts312](https://github.com/beverts312)! - Selecting a room on the floor plan of a building now opens a panel with
  everything in it, instead of leaving for the page of the room, which the panel
  links to. `?room=<name>` in the URL opens it. Other plugins can add sections to it
  with `RoomSectionBlueprint`.
