# temporal-common

Shared contract for the Temporal plugin.

- **Permissions**: `temporal.namespace.read`, `temporal.workflow.read`,
  `temporal.workflow.payload.read`, `temporal.schedule.read` and
  `temporal.schedule.control`, all basic permissions, and `temporalPermissions`.
  [temporal-backend](../temporal-backend/README.md#permissions) explains them.
- **API client**: `DefaultApiClient` and its types, generated from the spec in
  [temporal-backend](../temporal-backend/README.md). Run `yarn generate` there
  after changing it.

To use Temporal from a backend plugin, see
[temporal-node](../temporal-node/README.md).
