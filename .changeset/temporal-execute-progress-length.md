---
'@beverts312/backstage-plugin-scaffolder-backend-module-temporal': patch
---

`temporal:workflow:execute` cuts off long progress messages, so that a big query
result can't fill the task log.
