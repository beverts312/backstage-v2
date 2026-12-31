# @beverts312/backstage-plugin-scaffolder-backend-module-temporal

## 0.2.0

### Patch Changes

- Updated dependencies []:
  - @beverts312/backstage-plugin-temporal-node@0.2.0

## 0.1.0

### Minor Changes

- [#300](https://github.com/beverts312/backstage-v2/pull/300) [`b66078d`](https://github.com/beverts312/backstage-v2/commit/b66078dfdc17a9ea16b83fa6284af7210fed0714) Thanks [@beverts312](https://github.com/beverts312)! - Add the `temporal:workflow:execute` action, which starts a workflow and waits
  for its result. It can write the workflow's progress to the task log, and
  cancels the workflow if the task is cancelled.

- [#303](https://github.com/beverts312/backstage-v2/pull/303) [`92e90a8`](https://github.com/beverts312/backstage-v2/commit/92e90a8614323bbed4c64663404de73a978ae508) Thanks [@beverts312](https://github.com/beverts312)! - Add the `temporal:workflow:query` and `temporal:workflow:update` actions, which
  ask a workflow for something, or change it, and output the result.

- [#302](https://github.com/beverts312/backstage-v2/pull/302) [`4d6e997`](https://github.com/beverts312/backstage-v2/commit/4d6e9976f925a1f8d1b04d8ff6ec732235a1f00e) Thanks [@beverts312](https://github.com/beverts312)! - Add the `temporal:workflow:signal` and `temporal:workflow:signalWithStart`
  actions, which send a signal to a workflow. The second one starts the workflow if
  it isn't running. A retry of the task doesn't send the signal again.

- [#266](https://github.com/beverts312/backstage-v2/pull/266) [`458f6e1`](https://github.com/beverts312/backstage-v2/commit/458f6e1020831a48b983eba71844d5b72812830b) Thanks [@beverts312](https://github.com/beverts312)! - Add the `temporal:workflow:start` scaffolder action, which starts a Temporal
  workflow from a software template. Templates can only use the workflows in
  `temporal.scaffolder.allow`, a retried step finds the workflow it started
  before, and every workflow records the user, template and task.

### Patch Changes

- [`3242fb1`](https://github.com/beverts312/backstage-v2/commit/3242fb15db394b7a0845f2a9684a87754f13087d) Thanks [@beverts312](https://github.com/beverts312)! - `temporal:workflow:execute` cuts off long progress messages, so that a big query
  result can't fill the task log.

- [#306](https://github.com/beverts312/backstage-v2/pull/306) [`be80a44`](https://github.com/beverts312/backstage-v2/commit/be80a44a62b26034abea44647ffd4894b9b5266d) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain how to try the actions from nothing, list the example
  templates, and have a security section.
- Updated dependencies [[`e970177`](https://github.com/beverts312/backstage-v2/commit/e970177ffc1f27ae814f9faf32883e77dd268f98), [`bea6d31`](https://github.com/beverts312/backstage-v2/commit/bea6d319b759e87346cd8779907ea86a795ed061), [`728effd`](https://github.com/beverts312/backstage-v2/commit/728effda2f01311f2088fa7e2c4c1a64776e7a40), [`be80a44`](https://github.com/beverts312/backstage-v2/commit/be80a44a62b26034abea44647ffd4894b9b5266d)]:
  - @beverts312/backstage-plugin-temporal-node@0.1.0
