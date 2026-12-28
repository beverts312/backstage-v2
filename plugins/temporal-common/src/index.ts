/**
 * Common permissions and types for the Temporal plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-temporal-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export { TEMPORAL_PLUGIN_ID } from './constants';
export {
  temporalNamespaceReadPermission,
  temporalPermissions,
  temporalScheduleControlPermission,
  temporalScheduleReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalWorkflowReadPermission,
} from './permissions';
export { DefaultApiClient } from './schema/openapi';
export type {
  TemporalConnection,
  TemporalNamespace,
  TemporalNamespaceList,
} from './schema/openapi';
