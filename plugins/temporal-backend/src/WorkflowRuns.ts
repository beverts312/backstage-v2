import { NotFoundError } from '@backstage/errors';
import {
  TemporalActivityState,
  TemporalFailure,
  TemporalPayload,
  TemporalPendingActivity,
  TemporalWorkflowInitiator,
  TemporalWorkflowRun,
  TemporalWorkflowRunDetail,
  TemporalWorkflowRunList,
  TemporalWorkflowRunPayloads,
  TemporalWorkflowStatus,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import {
  DEFAULT_LIMIT,
  fromCursor,
  present,
  STATUSES,
  toCursor,
  toTime,
} from './convert';
import { toPayload, toPayloads } from './payloads';
import { TemporalRequests, WorkflowService } from './TemporalRequests';
import { toVisibilityQuery, WorkflowRunFilter } from './visibilityQuery';

export interface WorkflowRunRef {
  namespace: string;
  workflowId: string;
  runId: string;
}

type DescribeResponse = Awaited<
  ReturnType<WorkflowService['describeWorkflowExecution']>
>;
type RawInfo = NonNullable<DescribeResponse['workflowExecutionInfo']>;
type RawActivity = DescribeResponse['pendingActivities'][number];
type RawFailure = NonNullable<RawActivity['lastFailure']>;
type HistoryEvent = NonNullable<
  NonNullable<
    Awaited<
      ReturnType<WorkflowService['getWorkflowExecutionHistory']>
    >['history']
  >['events']
>[number];

/** `HISTORY_EVENT_FILTER_TYPE_CLOSE_EVENT` in Temporal's API. */
const CLOSE_EVENT = 2;

/** What temporal:workflow:start puts in the memo starts with this. */
const BACKSTAGE_MEMO = 'backstage.';

/** By their number in Temporal's API. */
const ACTIVITY_STATES: Record<number, TemporalActivityState> = {
  1: 'scheduled',
  2: 'started',
  3: 'cancel-requested',
  4: 'paused',
  5: 'pause-requested',
};

function toRun(info: RawInfo): TemporalWorkflowRun {
  return {
    workflowId: info.execution?.workflowId ?? '',
    runId: info.execution?.runId ?? '',
    workflowType: info.type?.name ?? '',
    status: STATUSES[info.status ?? 0] ?? 'running',
    ...present({
      taskQueue: info.taskQueue,
      startTime: toTime(info.startTime),
      closeTime: toTime(info.closeTime),
    }),
  };
}

/**
 * The error, then its causes. Leaves out stack traces, and the details of an
 * error, which are payloads.
 */
function toFailures(failure: RawFailure | null | undefined): TemporalFailure[] {
  const failures: TemporalFailure[] = [];
  for (let next = failure; next; next = next.cause) {
    failures.push({
      message: next.message ?? '',
      ...present({ type: next.applicationFailureInfo?.type }),
    });
  }
  return failures;
}

function toActivity(activity: RawActivity): TemporalPendingActivity {
  const lastFailure = toFailures(activity.lastFailure);
  return {
    activityId: activity.activityId ?? '',
    activityType: activity.activityType?.name ?? '',
    state: ACTIVITY_STATES[activity.state ?? 0] ?? 'scheduled',
    attempt: activity.attempt ?? 1,
    ...present({
      maximumAttempts: activity.maximumAttempts,
      lastStartedTime: toTime(activity.lastStartedTime),
      lastHeartbeatTime: toTime(activity.lastHeartbeatTime),
      nextAttemptTime: toTime(activity.nextAttemptScheduleTime),
      lastFailure: lastFailure.length ? lastFailure : undefined,
    }),
  };
}

function toInitiator(memo: RawInfo['memo']): TemporalWorkflowInitiator {
  const read = (key: string) => {
    const raw = memo?.fields?.[`${BACKSTAGE_MEMO}${key}`];
    const value = raw && toPayload(raw).value;
    return typeof value === 'string' ? value : undefined;
  };
  return present({
    user: read('initiatedBy'),
    template: read('template'),
    taskId: read('taskId'),
  });
}

/** Reads workflow runs. Whoever calls this has checked the permissions. */
export class WorkflowRuns {
  constructor(
    private readonly requests: TemporalRequests,
    private readonly temporal: TemporalClientService,
  ) {}

  async list(
    namespace: string,
    options: WorkflowRunFilter & { limit?: number; cursor?: string },
  ): Promise<TemporalWorkflowRunList> {
    const { limit = DEFAULT_LIMIT, cursor, ...filter } = options;
    const query = toVisibilityQuery(filter);
    const page = await this.requests.send(namespace, service =>
      service.listWorkflowExecutions({
        namespace,
        pageSize: limit,
        query,
        ...fromCursor(cursor),
      }),
    );
    return {
      items: page.executions.map(toRun),
      ...toCursor(page.nextPageToken),
    };
  }

  async get(ref: WorkflowRunRef): Promise<TemporalWorkflowRunDetail> {
    const { info, pendingActivities } = await this.describe(ref);
    const run = toRun(info);
    const parent = info.parentExecution;
    const initiator = toInitiator(info.memo);
    return {
      ...run,
      ...(parent?.workflowId
        ? {
            parent: {
              workflowId: parent.workflowId,
              runId: parent.runId ?? '',
            },
          }
        : {}),
      ...(Object.keys(initiator).length ? { initiator } : {}),
      ...(await this.failureOf(ref, run.status)),
      pendingActivities: pendingActivities.map(toActivity),
      ...present({
        uiUrl: this.temporal.getUiUrl(ref.namespace, run.workflowId, run.runId),
      }),
    };
  }

  /** These can have secrets in them. */
  async getPayloads(ref: WorkflowRunRef): Promise<TemporalWorkflowRunPayloads> {
    const { info } = await this.describe(ref);
    const isCompleted = STATUSES[info.status ?? 0] === 'completed';
    const [first, close] = await Promise.all([
      this.event(ref, 'first'),
      isCompleted ? this.event(ref, 'close') : undefined,
    ]);
    const completed = close?.workflowExecutionCompletedEventAttributes;
    const memo: [string, TemporalPayload][] = Object.entries(
      info.memo?.fields ?? {},
    )
      .filter(([key]) => !key.startsWith(BACKSTAGE_MEMO))
      .map(([key, raw]) => [key, toPayload(raw)]);
    return {
      input: toPayloads(first?.workflowExecutionStartedEventAttributes?.input),
      ...(completed ? { result: toPayloads(completed.result) } : {}),
      memo: Object.fromEntries(memo),
    };
  }

  private async describe({ namespace, workflowId, runId }: WorkflowRunRef) {
    const response = await this.requests.send(namespace, service =>
      service.describeWorkflowExecution({
        namespace,
        execution: { workflowId, runId },
      }),
    );
    const { workflowExecutionInfo: info, pendingActivities } = response;
    if (!info) {
      throw new NotFoundError(`No workflow run '${runId}'`);
    }
    return { info, pendingActivities };
  }

  /** Only the last event of the history says why a run failed. */
  private async failureOf(
    ref: WorkflowRunRef,
    status: TemporalWorkflowStatus,
  ): Promise<{ failure?: TemporalFailure[] }> {
    if (status !== 'failed' && status !== 'terminated') {
      return {};
    }
    const close = await this.event(ref, 'close');
    const reason = close?.workflowExecutionTerminatedEventAttributes?.reason;
    const failure = reason
      ? [{ message: reason }]
      : toFailures(close?.workflowExecutionFailedEventAttributes?.failure);
    return failure.length ? { failure } : {};
  }

  private async event(
    { namespace, workflowId, runId }: WorkflowRunRef,
    which: 'first' | 'close',
  ): Promise<HistoryEvent | undefined> {
    const { history } = await this.requests.send(namespace, service =>
      service.getWorkflowExecutionHistory({
        namespace,
        execution: { workflowId, runId },
        maximumPageSize: 1,
        ...(which === 'close' ? { historyEventFilterType: CLOSE_EVENT } : {}),
      }),
    );
    return history?.events?.[0];
  }
}
