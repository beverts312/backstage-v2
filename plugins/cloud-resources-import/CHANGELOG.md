# @beverts312/backstage-plugin-cloud-resources-import

## 0.3.1

### Patch Changes

- Updated dependencies [[`468f557`](https://github.com/beverts312/backstage-v2/commit/468f557f824103feada0d3c21bd409e5e9d591ea), [`59177a4`](https://github.com/beverts312/backstage-v2/commit/59177a47c13c1c9e1c0d698320f91f3171fe7606), [`2bfb054`](https://github.com/beverts312/backstage-v2/commit/2bfb054ca18e05c1f823917ac399bf825d730801)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.2.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.5.0

## 0.3.0

### Patch Changes

- [#587](https://github.com/beverts312/backstage-v2/pull/587) [`24bc6bf`](https://github.com/beverts312/backstage-v2/commit/24bc6bfe570d4a5ecd2cc5592547fff026b15418) Thanks [@beverts312](https://github.com/beverts312)! - Add a command line tool for the cloud resources importer. `cloud-resources-import plan` shows what an
  import would change, and `sync` opens a pull request or writes to a local checkout. It comes with an
  example GitHub Actions workflow.
- Updated dependencies [[`b63e203`](https://github.com/beverts312/backstage-v2/commit/b63e203593c97a0c7e992870b5984e6b78b58890)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.4.0

## 0.2.0

### Minor Changes

- [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87) Thanks [@beverts312](https://github.com/beverts312)! - Add the `dns-record` cloud resource type, and import DNS records from Route 53 and Cloudflare.

  - `dns-record`: `dnsZone`, `domain`, `recordType`, `values[]`, `ttl`, `proxied`, `routingPolicy` and `targets[]`. A record `dependsOn` its zone and its targets. Records with the same name and type are one resource.
  - The AWS and Cloudflare providers import records when a source lists `dns-record` in `types`. A Cloudflare token needs DNS Read for it, and an AWS role of your own needs `route53:ListResourceRecordSets`.
  - The importer sets the `targets` of `A`, `AAAA` and `CNAME` records by matching their host names with the `dnsName`, `endpoint` and `domains` of other resources, including resources of other vendors that are already in the entity repo.

- [#170](https://github.com/beverts312/backstage-v2/pull/170) [`4cf2bfd`](https://github.com/beverts312/backstage-v2/commit/4cf2bfd252d7203e6b5437795f08f780e94246ea) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import-cloudflare`, the Cloudflare provider for the importer. It discovers accounts, zones, R2 buckets, D1 databases, Queues and Workers in each account, with dead letter queues and Workers' queue triggers, using a read-only API token.

  When a new resource's entity name is taken, the importer now adds its type before falling back to a hash, so an `orders` database and an `orders` queue in one account become `prod-orders` and `prod-orders-queue`.

- [#167](https://github.com/beverts312/backstage-v2/pull/167) [`778b071`](https://github.com/beverts312/backstage-v2/commit/778b07123c871f1bb21344b2fd5ba62fd896b8a9) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import`, the core of the cloud resources importer. It has the `CloudProvider` interface for vendor providers, the importer config schema (`parseImportConfig`), stable entity names (`allocateEntityNames`), the mapping registry of fields the importer owns for each vendor and type, tag mapping and excludes, and `buildEntity`, which turns a discovered resource into a validated `Resource` entity with its references resolved.

- [#169](https://github.com/beverts312/backstage-v2/pull/169) [`58ccfc4`](https://github.com/beverts312/backstage-v2/commit/58ccfc4c229b0280152a4ddde8f99e3b8d56cf69) Thanks [@beverts312](https://github.com/beverts312)! - Add publishing to GitHub. `readGithubRepoFiles` reads the entity repo through the GitHub API, without a checkout. `publishPlan` puts a plan in the config's import pull request: the `cloud-import/<name>` branch is reset each run to one commit on the base branch, made with the Git Data API. The open PR is updated or a new one is opened, the branch is left alone when nothing changed, and empty plans close the PR. `formatPlanMarkdown` and `planTitle` describe a plan for the PR. Any Octokit client works.

- [#268](https://github.com/beverts312/backstage-v2/pull/268) [`1d5c438`](https://github.com/beverts312/backstage-v2/commit/1d5c438d9f1bfae7f3f031d0d9698703443a5390) Thanks [@beverts312](https://github.com/beverts312)! - Import gateways, firewalls, private endpoints, API gateways, streams, container services, warehouses and file systems.

  - AWS and Google import all eight types, and Cloudflare imports the custom WAF rules of each zone as `firewall`. AWS also imports ECS clusters as `cluster`. FSx and Apigee are off unless a source sets `includeFsx` or `includeApigee`.
  - Firewall rules are written in a fixed order, so the order an API returns them in never changes a file.
  - An AWS role of your own needs the new actions in `READ_ONLY_POLICY`, and a Cloudflare token needs Zone WAF Read.

- [#168](https://github.com/beverts312/backstage-v2/pull/168) [`ec762b2`](https://github.com/beverts312/backstage-v2/commit/ec762b21379983b141a1dd89c2fe5df97b65b65c) Thanks [@beverts312](https://github.com/beverts312)! - Add import plans. `discoverResources` runs each source's provider one scope at a time and records the scopes that fail. `planImport` compares what was found with the files in the entity repo, and works out which files to create, update and delete. Updates set or remove only the importer's fields and keep comments and hand-added fields, and type changes happen in place. Deletions are skipped for vendors with a failed scope, types that weren't discovered and files marked `import: ignore`, and a `MassDeletionError` stops runs that would delete too much. `formatPlan` and `summarizePlan` describe a plan, and `readRepoFiles` and `applyPlanToDirectory` work with a local checkout. `DiscoveryContext` now has the `types` to discover.

### Patch Changes

- [#215](https://github.com/beverts312/backstage-v2/pull/215) [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448) Thanks [@beverts312](https://github.com/beverts312)! - Publish pull requests with the new `catalog-repo-node` library. Nothing changes in how the importer is used.
- Updated dependencies [[`487f11e`](https://github.com/beverts312/backstage-v2/commit/487f11e0bb8b2d8a73d5dcf6dc0f1bda9bcd2925), [`c97912e`](https://github.com/beverts312/backstage-v2/commit/c97912e87e210fbfe0ec66373034c1395231f448), [`8d92466`](https://github.com/beverts312/backstage-v2/commit/8d924663a0c5a76ef63d5f37d0a8a9c7730c1578), [`bab9933`](https://github.com/beverts312/backstage-v2/commit/bab9933c065d03fb4fe30156607c0b1664631a87), [`4a0f4b8`](https://github.com/beverts312/backstage-v2/commit/4a0f4b8966bd74c735dc5a55e996c30aeff46142), [`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`306936f`](https://github.com/beverts312/backstage-v2/commit/306936ffb1166ea816b4d14488df51522728e0b5), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a), [`3d95b1b`](https://github.com/beverts312/backstage-v2/commit/3d95b1b0d1e1a054abd21a64091240fe8bf29d60), [`aab5018`](https://github.com/beverts312/backstage-v2/commit/aab501822066cbd3d76f1a97c3587e1144eb2492), [`592e165`](https://github.com/beverts312/backstage-v2/commit/592e1657d90b8e319953f66f29a7f8c701c00479), [`c36923f`](https://github.com/beverts312/backstage-v2/commit/c36923faa02262f9422e6e7b3aaa08b36fef8889), [`922796b`](https://github.com/beverts312/backstage-v2/commit/922796b93c65f6d3c2c5f5c553e82072ee55503a), [`8bcbdbe`](https://github.com/beverts312/backstage-v2/commit/8bcbdbe6f7e4b50d91378bf08ca8e88413ab0101)]:
  - @beverts312/backstage-plugin-catalog-repo-node@0.1.0
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0
