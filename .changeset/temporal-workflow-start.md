---
'@beverts312/backstage-plugin-scaffolder-backend-module-temporal': minor
---

Add the `temporal:workflow:start` scaffolder action, which starts a Temporal
workflow from a software template. Templates can only use the workflows in
`temporal.scaffolder.allow`, a retried step finds the workflow it started
before, and every workflow records the user, template and task.
