# @beverts312/backstage-plugin-cloud-resources

## 0.3.0

### Minor Changes

- [#166](https://github.com/beverts312/backstage-v2/pull/166) [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2) Thanks [@beverts312](https://github.com/beverts312)! - Add the `api-gateway`, `stream`, `container-service`, `warehouse` and `filesystem` cloud resource types.

  - `api-gateway`: `protocol`, `endpoint`, `domains[]` and `backends[]`, which route to each backend.
  - `stream`: `engine`, `partitions`, `retention`, `consumers[]` and `encryptionKey`. Each consumer `dependsOn` the stream, as topic subscribers do.
  - `container-service`: `image`, `desiredCount`, `cluster`, `subnets[]` and `identity`.
  - `warehouse`: `engine`, `endpoint`, `encryptionKey` and `subnets[]`.
  - `filesystem`: `protocol` (`nfs` or `smb`), `throughput`, `encryptionKey` and `subnets[]`.

  The vendor registry has terms for the new types, and the details card shows their fields.

  Cloud Run services are now `container-service` resources. Google's term for `function` changes from "Cloud Run service" to "Cloud Run function", and `container-service` is "Cloud Run service". Existing Cloud Run services with `type: function` keep working, but show as "Cloud Run function" until you change their type to `container-service`.

- [#139](https://github.com/beverts312/backstage-v2/pull/139) [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a) Thanks [@beverts312](https://github.com/beverts312)! - Add the `gateway`, `firewall` and `private-endpoint` cloud resource types.

  - `gateway`: internet, NAT, VPN and transit gateways, with `gatewayType`, `networks[]`, `subnet` and `publicIps[]`.
  - `firewall`: security groups, VPC firewall rules, network security groups and WAF rulesets, with `rules[]` and `appliesTo[]`. Each resource in `appliesTo[]` `dependsOn` the firewall, and gets a new `protects` edge kind.
  - `private-endpoint`: PrivateLink, Private Service Connect and Azure private endpoints, with `service`, `subnet` and `dnsName`.

  The vendor registry has AWS, Google Cloud, Azure and Cloudflare terms for the new types, and the details card shows their fields. Firewall rules are listed one per line.

### Patch Changes

- Updated dependencies [[`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0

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
