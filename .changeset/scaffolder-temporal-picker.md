---
'@beverts312/backstage-plugin-scaffolder-temporal': minor
'@beverts312/backstage-plugin-temporal-common': minor
---

Add the `TemporalWorkflowPicker` field for software templates. It picks a worker
from the catalog, by its new `temporal.io/*` annotations, and one of its workflow
types. `temporal-common` has the names of the annotations and
`getTemporalWorker`, which reads them.
