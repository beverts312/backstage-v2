# @beverts312/backstage-plugin-cloud-resources

## 0.2.0

### Minor Changes

- [#93](https://github.com/beverts312/backstage-v2/pull/93) [`15f9cf9`](https://github.com/beverts312/backstage-v2/commit/15f9cf96fa5aac2fd4897dafdeaaade399fcec09) Thanks [@beverts312](https://github.com/beverts312)! - Add a Resources tab to account entities, listing the account's resources grouped by type with vendor, region and environment filters, breadcrumbs through parent accounts and a child accounts list. Add a Vendor filter to the catalog index. Expired certificates and those expiring within 30 days are flagged on the account tab and the certificate details card.

- [#92](https://github.com/beverts312/backstage-v2/pull/92) [`65ff364`](https://github.com/beverts312/backstage-v2/commit/65ff364c2865cfbaa838390cc7bbff046944344c) Thanks [@beverts312](https://github.com/beverts312)! - Add entity cards for cloud resources: an overview (vendor, account, region, environment, ID and a console link), a per-type details card, and a related resources card grouped as lives in, contains, depends on and used by. They show only on `Resource` entities with a cloud resource type, with icons for the known vendors and a generic fallback.

### Patch Changes

- [#94](https://github.com/beverts312/backstage-v2/pull/94) [`3e61b44`](https://github.com/beverts312/backstage-v2/commit/3e61b447daf64fde3ff8708fa9a063eda3481fbf) Thanks [@beverts312](https://github.com/beverts312)! - Document the plugin: install steps for the frontend plugin and the catalog module, and a field reference for every type and the relations it produces. Add a dev app with mock sign-in and Playwright tests. The catalog vendor filter now lists the `spec.vendor` values as written, as the picker showed them that way in its dropdown anyway.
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
