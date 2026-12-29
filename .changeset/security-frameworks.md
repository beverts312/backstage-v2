---
'@beverts312/backstage-plugin-security-common': minor
'@beverts312/backstage-plugin-security-backend': minor
'@beverts312/backstage-plugin-security': minor
---

Compliance frameworks, whose controls are mapped to policies. `/security/frameworks`
shows how each control does, admins edit frameworks there, and the import takes
them too.

The API has `/frameworks`, `/framework-postures` and `GET /policies/{id}/controls`,
and `SecurityApi` a method for each. The import bundle has an optional `frameworks`,
and `controlStatus` decides the status of a control.
