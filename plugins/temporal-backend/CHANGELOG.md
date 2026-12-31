# @beverts312/backstage-plugin-temporal-backend

## 0.2.0

### Minor Changes

- [`504ef9b`](https://github.com/beverts312/backstage-v2/commit/504ef9bbbf32ff69bfa89eb10911608a9c921334) Thanks [@beverts312](https://github.com/beverts312)! - Actions for software templates and AI agents to look into Temporal: `list-namespaces`,
  `list-workflow-runs`, `get-workflow-run`, `list-schedules` and `get-schedule`. Inputs and
  results are only in `get-workflow-run-payloads`, which is audited. To use them, add
  `temporal` to `backend.actions.pluginSources`.

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-temporal-common@0.2.0
  - @beverts312/backstage-plugin-temporal-node@0.2.0

## 0.1.0

### Minor Changes

- [#277](https://github.com/beverts312/backstage-v2/pull/277) [`e970177`](https://github.com/beverts312/backstage-v2/commit/e970177ffc1f27ae814f9faf32883e77dd268f98) Thanks [@beverts312](https://github.com/beverts312)! - Add `temporal-backend`, an API to browse self-hosted Temporal clusters, starting
  with their namespaces, and `temporal-common` with its permissions and API
  client. `temporal-node` can list and describe namespaces and link to schedules.
  It no longer gives plugins the `temporal-system` namespace unless a connection
  lists it.

- [#295](https://github.com/beverts312/backstage-v2/pull/295) [`d8dab18`](https://github.com/beverts312/backstage-v2/commit/d8dab1873e7534190067cd06773ff7a8580ab969) Thanks [@beverts312](https://github.com/beverts312)! - Add an API for schedules to `temporal-backend`: list and show them, and pause,
  unpause and trigger them with a separate permission and audit events.

- [#294](https://github.com/beverts312/backstage-v2/pull/294) [`1e10bc7`](https://github.com/beverts312/backstage-v2/commit/1e10bc767a0985ed61cccdc7f8df07b36e5659cc) Thanks [@beverts312](https://github.com/beverts312)! - Add an API for workflow runs to `temporal-backend`: a list with filters and
  pages, one run with its pending activities, failure and who started it, and its
  input and result with a separate permission and audit events.

### Patch Changes

- [#296](https://github.com/beverts312/backstage-v2/pull/296) [`bea6d31`](https://github.com/beverts312/backstage-v2/commit/bea6d319b759e87346cd8779907ea86a795ed061) Thanks [@beverts312](https://github.com/beverts312)! - Add `temporal`, a page in Backstage to browse Temporal namespaces and their
  workflow runs. The other packages now list it as part of the same plugin.
- Updated dependencies [[`5b8c0c7`](https://github.com/beverts312/backstage-v2/commit/5b8c0c7f1b18e61713a0453cdd512e8244c290aa), [`e970177`](https://github.com/beverts312/backstage-v2/commit/e970177ffc1f27ae814f9faf32883e77dd268f98), [`bea6d31`](https://github.com/beverts312/backstage-v2/commit/bea6d319b759e87346cd8779907ea86a795ed061), [`728effd`](https://github.com/beverts312/backstage-v2/commit/728effda2f01311f2088fa7e2c4c1a64776e7a40), [`d8dab18`](https://github.com/beverts312/backstage-v2/commit/d8dab1873e7534190067cd06773ff7a8580ab969), [`be80a44`](https://github.com/beverts312/backstage-v2/commit/be80a44a62b26034abea44647ffd4894b9b5266d), [`1e10bc7`](https://github.com/beverts312/backstage-v2/commit/1e10bc767a0985ed61cccdc7f8df07b36e5659cc)]:
  - @beverts312/backstage-plugin-temporal-common@0.1.0
  - @beverts312/backstage-plugin-temporal-node@0.1.0
