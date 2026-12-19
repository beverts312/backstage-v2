---
'@beverts312/backstage-plugin-cloud-resources-import': minor
---

Add import plans. `discoverResources` runs each source's provider one scope at a time and records the scopes that fail. `planImport` compares what was found with the files in the entity repo, and works out which files to create, update and delete. Updates set or remove only the importer's fields and keep comments and hand-added fields, and type changes happen in place. Deletions are skipped for vendors with a failed scope, types that weren't discovered and files marked `import: ignore`, and a `MassDeletionError` stops runs that would delete too much. `formatPlan` and `summarizePlan` describe a plan, and `readRepoFiles` and `applyPlanToDirectory` work with a local checkout. `DiscoveryContext` now has the `types` to discover.
