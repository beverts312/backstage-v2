---
'@beverts312/backstage-plugin-scaffolder-backend-module-temporal': minor
---

Add the `temporal:workflow:execute` action, which starts a workflow and waits
for its result. It can write the workflow's progress to the task log, and
cancels the workflow if the task is cancelled.
