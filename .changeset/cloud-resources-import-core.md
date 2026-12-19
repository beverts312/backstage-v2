---
'@beverts312/backstage-plugin-cloud-resources-import': minor
---

Add `cloud-resources-import`, the core of the cloud resources importer. It has the `CloudProvider` interface for vendor providers, the importer config schema (`parseImportConfig`), stable entity names (`allocateEntityNames`), the mapping registry of fields the importer owns for each vendor and type, tag mapping and excludes, and `buildEntity`, which turns a discovered resource into a validated `Resource` entity with its references resolved.
