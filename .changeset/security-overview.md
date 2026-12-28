---
'@beverts312/backstage-plugin-security': minor
'@beverts312/backstage-plugin-security-backend': minor
'@beverts312/backstage-plugin-security-common': minor
---

`/security` is now an overview: how many entities are compliant, open findings by
severity, the worst systems, components and resources, and the oldest findings.
Before, it went to the policies. Each number opens the list that it counts, on the
new `/security/findings` and `/security/entities` pages, whose filters are in the
URL.

`GET /entities` lists how the entities that the caller may see do, worst first.
`SecurityApi` has `getOverview` and `listEntities`.
