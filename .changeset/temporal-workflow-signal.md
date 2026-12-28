---
'@beverts312/backstage-plugin-scaffolder-backend-module-temporal': minor
---

Add the `temporal:workflow:signal` and `temporal:workflow:signalWithStart`
actions, which send a signal to a workflow. The second one starts the workflow if
it isn't running. A retry of the task doesn't send the signal again.
