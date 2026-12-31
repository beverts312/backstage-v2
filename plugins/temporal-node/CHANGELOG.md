# @beverts312/backstage-plugin-temporal-node

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- [#277](https://github.com/beverts312/backstage-v2/pull/277) [`e970177`](https://github.com/beverts312/backstage-v2/commit/e970177ffc1f27ae814f9faf32883e77dd268f98) Thanks [@beverts312](https://github.com/beverts312)! - Add `temporal-backend`, an API to browse self-hosted Temporal clusters, starting
  with their namespaces, and `temporal-common` with its permissions and API
  client. `temporal-node` can list and describe namespaces and link to schedules.
  It no longer gives plugins the `temporal-system` namespace unless a connection
  lists it.

- [#263](https://github.com/beverts312/backstage-v2/pull/263) [`728effd`](https://github.com/beverts312/backstage-v2/commit/728effda2f01311f2088fa7e2c4c1a64776e7a40) Thanks [@beverts312](https://github.com/beverts312)! - Add `temporal-node`, a node library that gives backend plugins a
  `temporalClientServiceRef` service with clients for the self-hosted Temporal
  clusters in `temporal.connections`, over plaintext or mTLS, and links to their
  Temporal UI.

### Patch Changes

- [#296](https://github.com/beverts312/backstage-v2/pull/296) [`bea6d31`](https://github.com/beverts312/backstage-v2/commit/bea6d319b759e87346cd8779907ea86a795ed061) Thanks [@beverts312](https://github.com/beverts312)! - Add `temporal`, a page in Backstage to browse Temporal namespaces and their
  workflow runs. The other packages now list it as part of the same plugin.

- [#306](https://github.com/beverts312/backstage-v2/pull/306) [`be80a44`](https://github.com/beverts312/backstage-v2/commit/be80a44a62b26034abea44647ffd4894b9b5266d) Thanks [@beverts312](https://github.com/beverts312)! - The READMEs explain how to try the actions from nothing, list the example
  templates, and have a security section.
