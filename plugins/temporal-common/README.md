# temporal-common

Shared contract for the Temporal plugin.

- **Permissions**: `temporal.namespace.read`, `temporal.workflow.read`,
  `temporal.workflow.payload.read`, `temporal.schedule.read` and
  `temporal.schedule.control`, all basic permissions, and `temporalPermissions`.
  [temporal-backend](../temporal-backend/README.md#permissions) explains them.
- **Worker annotations**: `getTemporalWorker(entity)` reads which Temporal worker a
  catalog entity runs, and there are constants for the annotations' names.
  [scaffolder-temporal](../scaffolder-temporal/README.md#worker-annotations)
  explains them.
- **API client**: `DefaultApiClient` and its types, generated from the spec in
  [temporal-backend](../temporal-backend/README.md). Run `yarn generate` there
  after changing it.

## Security

These permissions only do something where they are checked, which is in
temporal-backend. A policy that allows everything by default, as Backstage's own
does, gives them to everyone who is signed in. See
[its security section](../temporal-backend/README.md#security).

## See also

To use Temporal from a backend plugin, see
[temporal-node](../temporal-node/README.md).
