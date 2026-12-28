import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  TemporalNamespace,
  TemporalNamespaceList,
  TemporalScheduleDetail,
  TemporalScheduleList,
  TemporalSchedulePayloads,
  TemporalWorkflowRef,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
  TemporalWorkflowStatus,
} from '@beverts312/backstage-plugin-temporal-common';

/**
 * Which workflow runs to list. A run has to match everything that is set.
 *
 * @public
 */
export interface TemporalWorkflowRunQuery {
  status?: TemporalWorkflowStatus[];
  workflowType?: string;
  /** The start of the workflow ID. */
  workflowId?: string;
  taskQueue?: string;
  /** Runs that this schedule started. */
  scheduleId?: string;
  /** An ISO time. */
  startedAfter?: string;
  /** An ISO time. */
  startedBefore?: string;
  /** How many at most. The backend has a default. */
  limit?: number;
  /** The `nextCursor` of the page before. */
  cursor?: string;
}

/**
 * Reads what is in Temporal.
 *
 * @public
 */
export interface TemporalApi {
  /**
   * The configured namespaces, and which clusters can't be reached. Needs
   * `temporal.namespace.read`.
   */
  listNamespaces(): Promise<TemporalNamespaceList>;

  /** One namespace. Needs `temporal.namespace.read`. */
  getNamespace(namespace: string): Promise<TemporalNamespace>;

  /** A page of workflow runs. Needs `temporal.workflow.read`. */
  listWorkflowRuns(
    namespace: string,
    query?: TemporalWorkflowRunQuery,
  ): Promise<TemporalWorkflowRunList>;

  /** One workflow run. Needs `temporal.workflow.read`. */
  getWorkflowRun(
    namespace: string,
    run: TemporalWorkflowRef,
  ): Promise<TemporalWorkflowRunDetail>;

  /**
   * The input, result and memo of a run. Needs
   * `temporal.workflow.payload.read`, and each call is an audit event.
   */
  getWorkflowRunPayloads(
    namespace: string,
    run: TemporalWorkflowRef,
  ): Promise<TemporalWorkflowRunPayloads>;

  /** A page of schedules. Needs `temporal.schedule.read`. */
  listSchedules(
    namespace: string,
    query?: { limit?: number; cursor?: string },
  ): Promise<TemporalScheduleList>;

  /** One schedule. Needs `temporal.schedule.read`. */
  getSchedule(
    namespace: string,
    scheduleId: string,
  ): Promise<TemporalScheduleDetail>;

  /**
   * The arguments and memo of a schedule. Needs
   * `temporal.workflow.payload.read`, and each call is an audit event.
   */
  getSchedulePayloads(
    namespace: string,
    scheduleId: string,
  ): Promise<TemporalSchedulePayloads>;

  /** Needs `temporal.schedule.control`. */
  pauseSchedule(
    namespace: string,
    scheduleId: string,
    note?: string,
  ): Promise<void>;

  /** Needs `temporal.schedule.control`. */
  unpauseSchedule(
    namespace: string,
    scheduleId: string,
    note?: string,
  ): Promise<void>;

  /**
   * Runs a schedule now. That follows its overlap policy, so it may not start
   * anything. Needs `temporal.schedule.control`.
   */
  triggerSchedule(namespace: string, scheduleId: string): Promise<void>;
}

/**
 * The API reference for {@link TemporalApi}.
 *
 * @public
 */
export const temporalApiRef = createApiRef<TemporalApi>({
  id: 'plugin.temporal.api',
});
