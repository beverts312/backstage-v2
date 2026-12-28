import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  TemporalNamespace,
  TemporalNamespaceList,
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
}

/**
 * The API reference for {@link TemporalApi}.
 *
 * @public
 */
export const temporalApiRef = createApiRef<TemporalApi>({
  id: 'plugin.temporal.api',
});
