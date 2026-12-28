import { randomUUID } from 'node:crypto';
import {
  TemporalOverlapPolicy,
  TemporalSchedule,
  TemporalScheduleDetail,
  TemporalScheduleList,
  TemporalSchedulePayloads,
  TemporalScheduleRun,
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
import { toSpec } from './scheduleSpec';
import { TemporalRequests, WorkflowService } from './TemporalRequests';

export interface ScheduleRef {
  namespace: string;
  scheduleId: string;
}

/** Something to do with a schedule. The note is stored on the schedule. */
export type ScheduleAction =
  | { type: 'pause' | 'unpause'; note: string }
  | { type: 'trigger' };

type DescribeResponse = Awaited<
  ReturnType<WorkflowService['describeSchedule']>
>;
type RawRun = NonNullable<
  NonNullable<DescribeResponse['info']>['recentActions']
>[number];
type SchedulePatch = NonNullable<
  Parameters<WorkflowService['patchSchedule']>[0]['patch']
>;

/** By their number in Temporal's API. Skipping is the default. */
const OVERLAP_POLICIES: Record<number, TemporalOverlapPolicy> = {
  0: 'skip',
  1: 'skip',
  2: 'buffer-one',
  3: 'buffer-all',
  4: 'cancel-other',
  5: 'terminate-other',
  6: 'allow-all',
};

/** Makes Temporal use the overlap policy of the schedule. */
const OWN_OVERLAP_POLICY = 0;

function toRun(raw: RawRun): TemporalScheduleRun {
  return present({
    scheduledTime: toTime(raw.scheduleTime),
    startTime: toTime(raw.actualTime),
    workflowId: raw.startWorkflowResult?.workflowId,
    runId: raw.startWorkflowResult?.runId,
    status: STATUSES[raw.startWorkflowStatus ?? 0],
  });
}

/** What the list and the detail both have, though in different places. */
function toSchedule(
  scheduleId: string,
  raw: {
    spec?: Parameters<typeof toSpec>[0];
    workflowType?: string | null;
    paused?: boolean | null;
    notes?: string | null;
    recentActions?: RawRun[] | null;
    futureActionTimes?: Parameters<typeof toTime>[0][] | null;
  },
): TemporalSchedule {
  return {
    scheduleId,
    paused: raw.paused ?? false,
    spec: toSpec(raw.spec),
    // Temporal has the latest one last.
    recentRuns: (raw.recentActions ?? []).map(toRun).reverse(),
    nextRunTimes: (raw.futureActionTimes ?? []).flatMap(t => toTime(t) ?? []),
    ...present({ workflowType: raw.workflowType, note: raw.notes }),
  };
}

function toPatch(action: ScheduleAction): SchedulePatch {
  switch (action.type) {
    case 'pause':
      return { pause: action.note };
    case 'unpause':
      return { unpause: action.note };
    default:
      // Not the SDK's trigger(), which starts a run next to an active one.
      return { triggerImmediately: { overlapPolicy: OWN_OVERLAP_POLICY } };
  }
}

/** Reads and controls schedules. Whoever calls this has checked permissions. */
export class Schedules {
  constructor(
    private readonly requests: TemporalRequests,
    private readonly temporal: TemporalClientService,
  ) {}

  async list(
    namespace: string,
    options: { limit?: number; cursor?: string },
  ): Promise<TemporalScheduleList> {
    const page = await this.requests.send(namespace, service =>
      service.listSchedules({
        namespace,
        maximumPageSize: options.limit ?? DEFAULT_LIMIT,
        ...fromCursor(options.cursor),
      }),
    );
    return {
      items: page.schedules.map(({ scheduleId, info }) =>
        toSchedule(scheduleId ?? '', {
          ...info,
          workflowType: info?.workflowType?.name,
        }),
      ),
      ...toCursor(page.nextPageToken),
    };
  }

  async get(ref: ScheduleRef): Promise<TemporalScheduleDetail> {
    const { schedule, info } = await this.describe(ref);
    const { state, policies } = schedule ?? {};
    const workflow = schedule?.action?.startWorkflow;
    return {
      ...toSchedule(ref.scheduleId, {
        ...info,
        ...state,
        spec: schedule?.spec,
        workflowType: workflow?.workflowType?.name,
      }),
      overlapPolicy: OVERLAP_POLICIES[policies?.overlapPolicy ?? 0] ?? 'skip',
      pauseOnFailure: policies?.pauseOnFailure ?? false,
      runCount: Number(info?.actionCount ?? 0),
      activeRuns: (info?.runningWorkflows ?? []).map(run => ({
        workflowId: run.workflowId ?? '',
        runId: run.runId ?? '',
      })),
      ...(state?.limitedActions
        ? { remainingRuns: Number(state.remainingActions ?? 0) }
        : {}),
      ...present({
        taskQueue: workflow?.taskQueue?.name,
        workflowId: workflow?.workflowId,
        createTime: toTime(info?.createTime),
        updateTime: toTime(info?.updateTime),
        uiUrl: this.temporal.getScheduleUiUrl(ref.namespace, ref.scheduleId),
      }),
    };
  }

  /** These can have secrets in them. */
  async getPayloads(ref: ScheduleRef): Promise<TemporalSchedulePayloads> {
    const { schedule, memo } = await this.describe(ref);
    return {
      input: toPayloads(schedule?.action?.startWorkflow?.input),
      memo: Object.fromEntries(
        Object.entries(memo?.fields ?? {}).map(([key, raw]) => [
          key,
          toPayload(raw),
        ]),
      ),
    };
  }

  async control(
    { namespace, scheduleId }: ScheduleRef,
    action: ScheduleAction,
  ): Promise<void> {
    // The client may send this again after a network error. With the same ID,
    // Temporal then doesn't do it twice.
    const requestId = randomUUID();
    await this.requests.send(namespace, service =>
      service.patchSchedule({
        namespace,
        scheduleId,
        requestId,
        identity: 'backstage',
        patch: toPatch(action),
      }),
    );
  }

  private describe({ namespace, scheduleId }: ScheduleRef) {
    return this.requests.send(namespace, service =>
      service.describeSchedule({ namespace, scheduleId }),
    );
  }
}
