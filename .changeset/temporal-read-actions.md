---
'@beverts312/backstage-plugin-temporal-backend': minor
---

Actions for software templates and AI agents to look into Temporal: `list-namespaces`,
`list-workflow-runs`, `get-workflow-run`, `list-schedules` and `get-schedule`. Inputs and
results are only in `get-workflow-run-payloads`, which is audited. To use them, add
`temporal` to `backend.actions.pluginSources`.
