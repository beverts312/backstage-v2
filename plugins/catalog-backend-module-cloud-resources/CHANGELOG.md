# @beverts312/backstage-plugin-catalog-backend-module-cloud-resources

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

- [#127](https://github.com/beverts312/backstage-v2/pull/127) [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a) Thanks [@beverts312](https://github.com/beverts312)! - Add typed edges and subnet placement for cloud resources.

  - `getResourceEdges(entity)` returns the typed, directed edges declared by a resource's reference fields (`contains`, `attached-to`, `routes-to`, `peers-with`, `triggers`, `publishes-to`, `encrypted-by`, `runs-as`, `dead-letters-to`). `RESOURCE_EDGE_KINDS` and `RESOURCE_EDGE_FIELDS` list the kinds and which field produces each.
  - `database`, `cache`, `cluster`, `function` and `load-balancer` resources take an optional `subnets[]` list of subnet references. The catalog processor emits `dependsOn` / `dependencyOf` for each.
  - The processor now derives its relations from `getResourceEdges`. The relations it emits are unchanged, except that it skips values in fields outside a type's schema that aren't references, where it used to throw.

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

- Updated dependencies [[`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578), [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142), [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0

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
