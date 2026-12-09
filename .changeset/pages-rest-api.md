---
'@beverts312/backstage-plugin-pages-backend': minor
---

Add the pages REST API under `/api/pages`, described by an OpenAPI spec: list, create, read, update and delete pages; save content as draft revisions (with a 409 when `baseRevisionId` is stale); publish and unpublish; and list, read and restore revisions. Editors see a page's latest draft, other readers its published revision, and pages that were never published are hidden from readers. Writes are recorded with the auditor.
