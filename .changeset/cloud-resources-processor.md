---
'@beverts312/backstage-plugin-catalog-backend-module-cloud-resources': minor
---

The processor now validates cloud resource specs and emits relations: `account` as `partOf` / `hasPart`, other reference fields as `dependsOn` / `dependencyOf`, and topic subscribers as dependents of the topic.
