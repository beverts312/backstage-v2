# @beverts312/backstage-plugin-catalog-backend-module-cloud-resources

## 0.2.0

### Minor Changes

- [#91](https://github.com/beverts312/backstage-v2/pull/91) [`2d1c85e`](https://github.com/beverts312/backstage-v2/commit/2d1c85e1a30cd634bd54b6c010c91cf336fc5ada) Thanks [@beverts312](https://github.com/beverts312)! - The processor now validates cloud resource specs and emits relations: `account` as `partOf` / `hasPart`, other reference fields as `dependsOn` / `dependencyOf`, and topic subscribers as dependents of the topic.

### Patch Changes

- Updated dependencies [[`91c4861`](https://github.com/beverts312/backstage-v2/commit/91c486100fcbd422a652a2743a659cbc253bb182)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.2.0

## 0.1.0

### Minor Changes

- [#63](https://github.com/beverts312/backstage-v2/pull/63) [`1661c54`](https://github.com/beverts312/backstage-v2/commit/1661c543d78dbc1a0030e5328daf8813b4244e8a) Thanks [@beverts312](https://github.com/beverts312)! - Add the Cloud Resources plugin packages: the frontend plugin, a catalog
  backend module that adds a (for now pass-through) cloud resources processor,
  and the common package with the plugin ID.

### Patch Changes

- Updated dependencies [[`1661c54`](https://github.com/beverts312/backstage-v2/commit/1661c543d78dbc1a0030e5328daf8813b4244e8a)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.1.0
