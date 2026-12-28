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
  TEMPORAL_NAMESPACE_ANNOTATION,
  TEMPORAL_TASK_QUEUE_ANNOTATION,
  TEMPORAL_WORKFLOW_TYPES_ANNOTATION,
  getTemporalWorker,
} from './entity';
export type { TemporalWorker } from './entity';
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
  TemporalActivityState,
  TemporalConnection,
  TemporalError,
  TemporalFailure,
  TemporalNamespace,
  TemporalNamespaceList,
  TemporalOverlapPolicy,
  TemporalPayload,
  TemporalPendingActivity,
  TemporalSchedule,
  TemporalScheduleCalendar,
  TemporalScheduleDetail,
  TemporalScheduleInterval,
  TemporalScheduleList,
  TemporalScheduleNote,
  TemporalSchedulePayloads,
  TemporalScheduleRun,
  TemporalScheduleSpec,
  TemporalWorkflowInitiator,
  TemporalWorkflowRef,
  TemporalWorkflowRun,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
  TemporalWorkflowStatus,
} from './schema/openapi';
