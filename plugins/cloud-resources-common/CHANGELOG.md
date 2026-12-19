# @beverts312/backstage-plugin-cloud-resources-common

## 0.3.0

### Minor Changes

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

## 0.2.0

### Minor Changes

- [#90](https://github.com/beverts312/backstage-v2/pull/90) [`91c4861`](https://github.com/beverts312/backstage-v2/commit/91c486100fcbd422a652a2743a659cbc253bb182) Thanks [@beverts312](https://github.com/beverts312)! - Add the cloud resource types, per-type field schemas and vendor registry (`aws`, `google`, `azure`, `cloudflare`, `github`, with terms and console links), plus the `isCloudResource` and `getCloudResourceSpec` helpers.

## 0.1.0

### Minor Changes

- [#63](https://github.com/beverts312/backstage-v2/pull/63) [`1661c54`](https://github.com/beverts312/backstage-v2/commit/1661c543d78dbc1a0030e5328daf8813b4244e8a) Thanks [@beverts312](https://github.com/beverts312)! - Add the Cloud Resources plugin packages: the frontend plugin, a catalog
  backend module that adds a (for now pass-through) cloud resources processor,
  and the common package with the plugin ID.
