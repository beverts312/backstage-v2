# @beverts312/backstage-plugin-cloud-resources-import

## 0.2.0

### Minor Changes

- [#170](https://github.com/beverts312/backstage-v2/pull/170) [`4cf2bfd`](https://github.com/beverts312/backstage-v2/commit/4cf2bfd252d7203e6b5437795f08f780e94246ea) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import-cloudflare`, the Cloudflare provider for the importer. It discovers accounts, zones, R2 buckets, D1 databases, Queues and Workers in each account, with dead letter queues and Workers' queue triggers, using a read-only API token.

  When a new resource's entity name is taken, the importer now adds its type before falling back to a hash, so an `orders` database and an `orders` queue in one account become `prod-orders` and `prod-orders-queue`.

- [#167](https://github.com/beverts312/backstage-v2/pull/167) [`778b071`](https://github.com/beverts312/backstage-v2/commit/778b07123c871f1bb21344b2fd5ba62fd896b8a9) Thanks [@beverts312](https://github.com/beverts312)! - Add `cloud-resources-import`, the core of the cloud resources importer. It has the `CloudProvider` interface for vendor providers, the importer config schema (`parseImportConfig`), stable entity names (`allocateEntityNames`), the mapping registry of fields the importer owns for each vendor and type, tag mapping and excludes, and `buildEntity`, which turns a discovered resource into a validated `Resource` entity with its references resolved.

- [#169](https://github.com/beverts312/backstage-v2/pull/169) [`58ccfc4`](https://github.com/beverts312/backstage-v2/commit/58ccfc4c229b0280152a4ddde8f99e3b8d56cf69) Thanks [@beverts312](https://github.com/beverts312)! - Add publishing to GitHub. `readGithubRepoFiles` reads the entity repo through the GitHub API, without a checkout. `publishPlan` puts a plan in the config's import pull request: the `cloud-import/<name>` branch is reset each run to one commit on the base branch, made with the Git Data API. The open PR is updated or a new one is opened, the branch is left alone when nothing changed, and empty plans close the PR. `formatPlanMarkdown` and `planTitle` describe a plan for the PR. Any Octokit client works.

- [#168](https://github.com/beverts312/backstage-v2/pull/168) [`ec762b2`](https://github.com/beverts312/backstage-v2/commit/ec762b21379983b141a1dd89c2fe5df97b65b65c) Thanks [@beverts312](https://github.com/beverts312)! - Add import plans. `discoverResources` runs each source's provider one scope at a time and records the scopes that fail. `planImport` compares what was found with the files in the entity repo, and works out which files to create, update and delete. Updates set or remove only the importer's fields and keep comments and hand-added fields, and type changes happen in place. Deletions are skipped for vendors with a failed scope, types that weren't discovered and files marked `import: ignore`, and a `MassDeletionError` stops runs that would delete too much. `formatPlan` and `summarizePlan` describe a plan, and `readRepoFiles` and `applyPlanToDirectory` work with a local checkout. `DiscoveryContext` now has the `types` to discover.

### Patch Changes

- Updated dependencies [[`2064f85`](https://github.com/beverts312/backstage-v2/commit/2064f85581c74407039fa37cdac410d331c06f0a), [`6887530`](https://github.com/beverts312/backstage-v2/commit/6887530e1708fa0ed415eca7a0d2d33125eccbd2), [`c1036cb`](https://github.com/beverts312/backstage-v2/commit/c1036cb4197dc3b49ccc8e32ed8756e3d4fcee7a)]:
  - @beverts312/backstage-plugin-cloud-resources-common@0.3.0
