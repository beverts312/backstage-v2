# @beverts312/backstage-plugin-cloud-resources-import-cloudflare

## 0.2.0

### Minor Changes

- [#170](https://github.com/beverts312/backstage-v2/pull/170) [`4cf2bfd`](https://github.com/beverts312/backstage-v2/commit/4cf2bfd252d7203e6b5437795f08f780e94246ea) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import-cloudflare`, the Cloudflare provider for the importer. It discovers accounts, zones, R2 buckets, D1 databases, Queues and Workers in each account, with dead letter queues and Workers' queue triggers, using a read-only API token.

  When a new resource's entity name is taken, the importer now adds its type before falling back to a hash, so an `orders` database and an `orders` queue in one account become `prod-orders` and `prod-orders-queue`.

### Patch Changes

- Updated dependencies [[`4cf2bfd`](https://github.com/beverts312/backstage-v2/commit/4cf2bfd252d7203e6b5437795f08f780e94246ea), [`778b071`](https://github.com/beverts312/backstage-v2/commit/778b07123c871f1bb21344b2fd5ba62fd896b8a9), [`58ccfc4`](https://github.com/beverts312/backstage-v2/commit/58ccfc4c229b0280152a4ddde8f99e3b8d56cf69), [`ec762b2`](https://github.com/beverts312/backstage-v2/commit/ec762b21379983b141a1dd89c2fe5df97b65b65c)]:
  - @beverts312/backstage-plugin-cloud-resources-import@0.2.0
