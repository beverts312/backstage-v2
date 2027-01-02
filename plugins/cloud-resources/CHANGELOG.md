# @beverts312/backstage-plugin-cloud-resources

## 0.5.0

### Minor Changes

- [#647](https://github.com/beverts312/backstage-v2/pull/647) [`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606) Thanks [@beverts312](https://github.com/beverts312)! - Add `trustedBy[]` and `access[]` to the `identity` type: who may act as an identity, and which buckets and secrets it can access at which level.

- [#655](https://github.com/beverts312/backstage-v2/pull/655) [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801) Thanks [@beverts312](https://github.com/beverts312)! - Show who may act as an identity and what it can access on its page, and which identities can access a resource on that resource's page. `access[]` and the identities in `trustedBy[]` are now catalog relations, and edges in diagrams: a new `can-access` kind with the level as its label, and `runs-as`.

### Patch Changes

- Updated dependencies [[`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606), [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.5.0

## 0.4.0

### Minor Changes

- [`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890) Thanks [@beverts312](https://github.com/beverts312)! - Browse the file systems that are mounted to Backstage, such as the share of a NAS, and import media
  assets from them. A `filesystem` in the catalog can say which machine has it, with `spec.server`, and
  what mounts it where, with `spec.mounts`. Those that `storage.mounts` in the app config allows have
  the tab **Objects**, to browse, download and import, and are in **Storage locations** at `/media`.

  `StorageService` has `openFilesystem` and `hasFilesystems`, and `MediaStoresService` has
  `listFilesystems`, which other implementations need too.

### Patch Changes

- Updated dependencies [[`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.4.0

## 0.3.0

### Minor Changes

- [#442](https://github.com/beverts312/backstage-v2/pull/442) [`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578) Thanks [@beverts312](https://github.com/beverts312)! - Add `storageClass`, `labels`, `lifecycleRules[]` and `cors[]` to the `bucket` type. The details card shows the storage class.

- [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87) Thanks [@beverts312](https://github.com/beverts312)! - Add the `dns-record` cloud resource type, and import DNS records from Route 53 and Cloudflare.

  - `dns-record`: `dnsZone`, `domain`, `recordType`, `values[]`, `ttl`, `proxied`, `routingPolicy` and `targets[]`. A record `dependsOn` its zone and its targets. Records with the same name and type are one resource.
  - The AWS and Cloudflare providers import records when a source lists `dns-record` in `types`. A Cloudflare token needs DNS Read for it, and an AWS role of your own needs `route53:ListResourceRecordSets`.
  - The importer sets the `targets` of `A`, `AAAA` and `CNAME` records by matching their host names with the `dnsName`, `endpoint` and `domains` of other resources, including resources of other vendors that are already in the entity repo.

- [#166](https://github.com/beverts312/backstage-v2/pull/166) [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2) Thanks [@beverts312](https://github.com/beverts312)! - Add the `api-gateway`, `stream`, `container-service`, `warehouse` and `filesystem` cloud resource types.

  - `api-gateway`: `protocol`, `endpoint`, `domains[]` and `backends[]`, which route to each backend.
  - `stream`: `engine`, `partitions`, `retention`, `consumers[]` and `encryptionKey`. Each consumer `dependsOn` the stream, as topic subscribers do.
  - `container-service`: `image`, `desiredCount`, `cluster`, `subnets[]` and `identity`.
  - `warehouse`: `engine`, `endpoint`, `encryptionKey` and `subnets[]`.
  - `filesystem`: `protocol` (`nfs` or `smb`), `throughput`, `encryptionKey` and `subnets[]`.

  The vendor registry has terms for the new types, and the details card shows their fields.

  Cloud Run services are now `container-service` resources. Google's term for `function` changes from "Cloud Run service" to "Cloud Run function", and `container-service` is "Cloud Run service". Existing Cloud Run services with `type: function` keep working, but show as "Cloud Run function" until you change their type to `container-service`.

- [#363](https://github.com/beverts312/backstage-v2/pull/363) [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142) Thanks [@beverts312](https://github.com/beverts312)! - Add a card with a small diagram of what is right next to a resource, system or component (`entity-card:cloud-resources/neighborhood`). It is off by default; turn it on under `app.extensions`.

- [#139](https://github.com/beverts312/backstage-v2/pull/139) [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a) Thanks [@beverts312](https://github.com/beverts312)! - Add the `gateway`, `firewall` and `private-endpoint` cloud resource types.

  - `gateway`: internet, NAT, VPN and transit gateways, with `gatewayType`, `networks[]`, `subnet` and `publicIps[]`.
  - `firewall`: security groups, VPC firewall rules, network security groups and WAF rulesets, with `rules[]` and `appliesTo[]`. Each resource in `appliesTo[]` `dependsOn` the firewall, and gets a new `protects` edge kind.
  - `private-endpoint`: PrivateLink, Private Service Connect and Azure private endpoints, with `service`, `subnet` and `dnsName`.

  The vendor registry has AWS, Google Cloud, Azure and Cloudflare terms for the new types, and the details card shows their fields. Firewall rules are listed one per line.

- [#359](https://github.com/beverts312/backstage-v2/pull/359) [`3625d34`](https://github.com/beverts312/backstage-v2/commit/3625d343a8ee919d03def9b3b1f62564c0751270) Thanks [@beverts312](https://github.com/beverts312)! - Add a **Diagram** tab to cloud resources, and to systems and components that may use some (`entity-content:cloud-resources/diagram`). It follows traffic, events and dependencies from the entity, in layers from ingress to data, as many steps as you pick. Security resources are collapsed until you show them.

- [#356](https://github.com/beverts312/backstage-v2/pull/356) [`3b4c70d`](https://github.com/beverts312/backstage-v2/commit/3b4c70da4bbc7a37e0b2b1f53c16c2c5b16838fd) Thanks [@beverts312](https://github.com/beverts312)! - Add a **Topology** tab to `network` and `account` resources (`entity-content:cloud-resources/topology`). It draws accounts, networks, zones and subnets with what is in them, the traffic between them and peered networks, and flags resources that are public, certificates that expire and data without an encryption key. Filter it, show it as a list, or download it as SVG or PNG.

### Patch Changes

- [#353](https://github.com/beverts312/backstage-v2/pull/353) [`7f20993`](https://github.com/beverts312/backstage-v2/commit/7f20993529e7f04bb30032b5496831c464127b67) Thanks [@beverts312](https://github.com/beverts312)! - Declare the `react` 18 and `react-router-dom` 6 peer dependencies that the Backstage packages this plugin uses already need.

- [#363](https://github.com/beverts312/backstage-v2/pull/363) [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142) Thanks [@beverts312](https://github.com/beverts312)! - Call ECS clusters "ECS cluster" instead of "EKS cluster". `getResourceTerm` takes the resource's `externalId` to tell them apart, and vendors can have a `termFor` for this.
- Updated dependencies [[`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578), [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142), [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a)]:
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
