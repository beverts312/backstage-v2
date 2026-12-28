import { LoggerService } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotFoundError,
  ServiceUnavailableError,
  toError,
} from '@backstage/errors';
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
import { Client, isGrpcServiceError } from '@temporalio/client';
import { toPayload, toPayloads } from './payloads';
import { toVisibilityQuery, WorkflowRunFilter } from './visibilityQuery';

export interface WorkflowRunRef {
  namespace: string;
  workflowId: string;
  runId: string;
}

type WorkflowService = Client['workflowService'];
type DescribeResponse = Awaited<
  ReturnType<WorkflowService['describeWorkflowExecution']>
>;
type RawInfo = NonNullable<DescribeResponse['workflowExecutionInfo']>;
type RawActivity = DescribeResponse['pendingActivities'][number];
type RawFailure = NonNullable<RawActivity['lastFailure']>;
type RawTimestamp = NonNullable<RawInfo['startTime']>;
type HistoryEvent = NonNullable<
  NonNullable<
    Awaited<
      ReturnType<WorkflowService['getWorkflowExecutionHistory']>
    >['history']
  >['events']
>[number];

const TIMEOUT_MS = 10_000;
const DEFAULT_LIMIT = 50;

/** gRPC status codes. */
const INVALID_ARGUMENT = 3;
const NOT_FOUND = 5;

/** `HISTORY_EVENT_FILTER_TYPE_CLOSE_EVENT` in Temporal's API. */
const CLOSE_EVENT = 2;

/** What temporal:workflow:start puts in the memo starts with this. */
const BACKSTAGE_MEMO = 'backstage.';

/** By their number in Temporal's API. */
const STATUSES: Record<number, TemporalWorkflowStatus> = {
  1: 'running',
  2: 'completed',
  3: 'failed',
  4: 'canceled',
  5: 'terminated',
  6: 'continued-as-new',
  7: 'timed-out',
  8: 'paused',
};

/** By their number in Temporal's API. */
const ACTIVITY_STATES: Record<number, TemporalActivityState> = {
  1: 'scheduled',
  2: 'started',
  3: 'cancel-requested',
  4: 'paused',
  5: 'pause-requested',
};

/** Leaves out what is not set, as `null`, `undefined`, an empty text or 0. */
function present<T extends object>(
  values: T,
): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value),
  ) as { [K in keyof T]?: NonNullable<T[K]> };
}

function toTime(time: RawTimestamp | null | undefined): string | undefined {
  if (!time) {
    return undefined;
  }
  const ms = Number(time.seconds ?? 0) * 1000 + (time.nanos ?? 0) / 1e6;
  return new Date(ms).toISOString();
}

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
  private readonly logger: LoggerService;
  private readonly temporal: TemporalClientService;

  constructor(options: {
    logger: LoggerService;
    temporal: TemporalClientService;
  }) {
    this.logger = options.logger;
    this.temporal = options.temporal;
  }

  async list(
    namespace: string,
    options: WorkflowRunFilter & { limit?: number; cursor?: string },
  ): Promise<TemporalWorkflowRunList> {
    const { limit = DEFAULT_LIMIT, cursor, ...filter } = options;
    const query = toVisibilityQuery(filter);
    const page = await this.call(namespace, service =>
      service.listWorkflowExecutions({
        namespace,
        pageSize: limit,
        query,
        ...(cursor ? { nextPageToken: Buffer.from(cursor, 'base64url') } : {}),
      }),
    );
    return {
      items: page.executions.map(toRun),
      ...present({
        nextCursor: Buffer.from(page.nextPageToken ?? []).toString('base64url'),
      }),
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
    const response = await this.call(namespace, service =>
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
    const { history } = await this.call(namespace, service =>
      service.getWorkflowExecutionHistory({
        namespace,
        execution: { workflowId, runId },
        maximumPageSize: 1,
        ...(which === 'close' ? { historyEventFilterType: CLOSE_EVENT } : {}),
      }),
    );
    return history?.events?.[0];
  }

  /**
   * Every request goes through here. `getClient` refuses a namespace that is
   * not configured.
   */
  private async call<T>(
    namespace: string,
    request: (service: WorkflowService) => Promise<T>,
  ): Promise<T> {
    try {
      const client = await this.temporal.getClient(namespace);
      return await client.withDeadline(Date.now() + TIMEOUT_MS, () =>
        request(client.workflowService),
      );
    } catch (e) {
      const error = toError(e);
      if (error.name === 'InputError') {
        throw error;
      }
      if (isGrpcServiceError(e) && e.code === NOT_FOUND) {
        throw new NotFoundError(
          `Temporal has no such namespace or workflow run: ${e.details}`,
        );
      }
      if (isGrpcServiceError(e) && e.code === INVALID_ARGUMENT) {
        throw new InputError(`Temporal refused the request: ${e.details}`);
      }
      // The error can have internal addresses in it.
      this.logger.warn(`Request to Temporal for '${namespace}' failed`, error);
      throw new ServiceUnavailableError(
        `Temporal is unavailable for namespace '${namespace}'`,
      );
    }
  }
}
