import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { InputError } from '@backstage/errors';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import {
  TemporalClientService,
  temporalClientServiceRef,
} from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import { temporalPlugin } from './plugin';

const json = (value: unknown) => ({
  metadata: { encoding: Buffer.from('json/plain') },
  data: Buffer.from(JSON.stringify(value)),
});
const at = (iso: string) => ({ seconds: Date.parse(iso) / 1000, nanos: 0 });
const every = (start: number, end: number) => [{ start, end, step: 1 }];

/** 3:30 on weekdays, and every two hours, a quarter past. */
const rawSpec = {
  structuredCalendar: [
    {
      // Temporal leaves out zeros.
      second: [{ step: 1 }],
      minute: [{ start: 30, end: 30, step: 1 }],
      hour: [{ start: 3, end: 3, step: 1 }],
      dayOfMonth: every(1, 31),
      month: every(1, 12),
      dayOfWeek: every(1, 5),
      comment: 'weekdays',
    },
  ],
  interval: [{ interval: { seconds: 7200 }, phase: { seconds: 900 } }],
  jitter: { seconds: 300 },
  timezoneName: 'America/Denver',
};
const spec = {
  calendars: [
    {
      second: '0',
      minute: '30',
      hour: '3',
      dayOfMonth: '*',
      month: '*',
      dayOfWeek: '1-5',
      year: '*',
      comment: 'weekdays',
    },
  ],
  intervals: [{ everySeconds: 7200, offsetSeconds: 900 }],
  excluded: [],
  jitterSeconds: 300,
  timezone: 'America/Denver',
};
const rawAction = (day: string, startWorkflowStatus: number) => ({
  scheduleTime: at(`${day}T03:30:00Z`),
  actualTime: at(`${day}T03:30:01Z`),
  startWorkflowResult: { workflowId: `nightly-${day}`, runId: day },
  startWorkflowStatus,
});
const timing = {
  recentActions: [rawAction('2026-12-01', 2), rawAction('2026-12-02', 1)],
  futureActionTimes: [at('2026-12-03T03:30:00Z')],
};
const common = {
  scheduleId: 'a/b',
  workflowType: 'greet',
  paused: true,
  note: 'Broken',
  spec,
  recentRuns: [
    {
      scheduledTime: '2026-12-02T03:30:00.000Z',
      startTime: '2026-12-02T03:30:01.000Z',
      workflowId: 'nightly-2026-12-02',
      runId: '2026-12-02',
      status: 'running',
    },
    {
      scheduledTime: '2026-12-01T03:30:00.000Z',
      startTime: '2026-12-01T03:30:01.000Z',
      workflowId: 'nightly-2026-12-01',
      runId: '2026-12-01',
      status: 'completed',
    },
  ],
  nextRunTimes: ['2026-12-03T03:30:00.000Z'],
};
const memo = { fields: { custom: json('SECRET') } };

const SCHEDULES = '/api/temporal/namespaces/default/schedules';
const SCHEDULE = `${SCHEDULES}/a%2Fb`;
const READ = 'temporal.schedule.read';
const READ_PAYLOADS = 'temporal.workflow.payload.read';
const CONTROL = 'temporal.schedule.control';
const target = { namespace: 'default', scheduleId: 'a/b' };

describe('schedules', () => {
  const service = {
    listSchedules: jest.fn(),
    describeSchedule: jest.fn(),
    patchSchedule: jest.fn(),
  };
  const getClient = jest.fn();
  const audit = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();
    getClient.mockResolvedValue({
      workflowService: service,
      withDeadline: (_: number, fn: () => unknown) => fn(),
    });
    service.patchSchedule.mockResolvedValue({});
    service.describeSchedule.mockResolvedValue({
      schedule: {
        spec: rawSpec,
        action: {
          startWorkflow: {
            workflowId: 'nightly',
            workflowType: { name: 'greet' },
            taskQueue: { name: 'samples' },
            input: { payloads: [json('SECRET')] },
          },
        },
        policies: { overlapPolicy: 2, pauseOnFailure: true },
        state: {
          paused: true,
          notes: 'Broken',
          limitedActions: true,
          remainingActions: 0,
        },
      },
      info: {
        ...timing,
        actionCount: 7,
        runningWorkflows: [
          { workflowId: 'nightly-2026-12-02', runId: '2026-12-02' },
        ],
        createTime: at('2026-11-01T00:00:00Z'),
      },
      memo,
    });
  });

  async function start(allowed = [READ, READ_PAYLOADS, CONTROL]) {
    const { server } = await startTestBackend({
      features: [
        temporalPlugin,
        mockServices.permissions.mock({
          authorize: async (requests: AuthorizePermissionRequest[]) =>
            requests.map(({ permission }) => ({
              result: allowed.includes(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
            })) as any,
        }).factory,
        mockServices.auditor.mock({
          createEvent: async ({ eventId, meta }: any) => ({
            success: async () => audit(eventId, meta, 'success'),
            fail: async ({ error }: any) => audit(eventId, meta, error.name),
          }),
        }).factory,
        createServiceFactory({
          service: temporalClientServiceRef,
          deps: {},
          factory: () =>
            ({
              getClient,
              getScheduleUiUrl: (...parts: string[]) => `ui:${parts.join('|')}`,
            } as unknown as TemporalClientService),
        }),
      ],
    });
    return request(server);
  }

  it('lists a page, without payloads', async () => {
    service.listSchedules.mockResolvedValue({
      schedules: [
        {
          scheduleId: 'a/b',
          memo,
          info: {
            ...timing,
            spec: rawSpec,
            workflowType: { name: 'greet' },
            notes: 'Broken',
            paused: true,
          },
        },
      ],
      nextPageToken: Buffer.from([1]),
    });
    const app = await start([READ]);
    const { status, body, text } = await app.get(SCHEDULES);
    expect(status).toBe(200);
    expect(body).toEqual({ items: [common], nextCursor: 'AQ' });
    expect(text).not.toContain('SECRET');

    await app.get(SCHEDULES).query({ limit: 5, cursor: 'AQ' });
    expect(service.listSchedules.mock.calls).toEqual([
      [{ namespace: 'default', maximumPageSize: 50 }],
      [
        {
          namespace: 'default',
          maximumPageSize: 5,
          nextPageToken: Buffer.from([1]),
        },
      ],
    ]);
  });

  it('gets a schedule, without payloads', async () => {
    const app = await start([READ]);
    const { status, body, text } = await app.get(SCHEDULE);
    expect(status).toBe(200);
    expect(body).toEqual({
      ...common,
      taskQueue: 'samples',
      workflowId: 'nightly',
      overlapPolicy: 'buffer-one',
      pauseOnFailure: true,
      runCount: 7,
      remainingRuns: 0,
      activeRuns: [{ workflowId: 'nightly-2026-12-02', runId: '2026-12-02' }],
      createTime: '2026-11-01T00:00:00.000Z',
      uiUrl: 'ui:default|a/b',
    });
    expect(text).not.toContain('SECRET');
    expect(service.describeSchedule).toHaveBeenCalledWith(target);
  });

  it('gives payloads to admins only, and audits that', async () => {
    const payload = { encoding: 'json/plain', sizeBytes: 8, value: 'SECRET' };
    const admin = await start();
    const response = await admin.get(`${SCHEDULE}/payloads`);
    expect(response.body).toEqual({
      input: [payload],
      memo: { custom: payload },
    });
    expect(response.headers['cache-control']).toBe('no-store');

    const reader = await start([READ]);
    expect((await reader.get(`${SCHEDULE}/payloads`)).status).toBe(403);
    expect(audit.mock.calls).toEqual([
      ['schedule-payload-read', target, 'success'],
      ['schedule-payload-read', target, 'NotAllowedError'],
    ]);
  });

  describe('control', () => {
    it.each([
      [
        'pause',
        { note: 'too slow' },
        { pause: 'Paused by user:default/mock in Backstage: too slow' },
      ],
      ['pause', {}, { pause: 'Paused by user:default/mock in Backstage' }],
      [
        'unpause',
        { note: 'fixed' },
        { unpause: 'Unpaused by user:default/mock in Backstage: fixed' },
      ],
    ])('can %s with %j', async (action, body, patch) => {
      const app = await start([CONTROL]);
      const response = await app.post(`${SCHEDULE}/${action}`).send(body);
      expect(response.status).toBe(204);
      expect(service.patchSchedule.mock.calls).toEqual([
        [expect.objectContaining({ ...target, patch })],
      ]);
      expect(audit.mock.calls).toEqual([
        [`schedule-${action}`, { ...target, ...body }, 'success'],
      ]);
    });

    it("triggers with the schedule's own overlap policy, also with an active run", async () => {
      const app = await start([CONTROL]);
      expect((await app.post(`${SCHEDULE}/trigger`)).status).toBe(204);
      expect((await app.post(`${SCHEDULE}/trigger`)).status).toBe(204);
      const requests = service.patchSchedule.mock.calls.map(([r]) => r);
      for (const { patch } of requests) {
        // 0 is "not specified". The SDK's trigger() sends "allow all".
        expect(patch).toEqual({ triggerImmediately: { overlapPolicy: 0 } });
      }
      // Each is its own request, but a retry of one has the same ID.
      expect(requests[0].requestId).toBeTruthy();
      expect(requests[0].requestId).not.toBe(requests[1].requestId);
      expect(audit.mock.calls[0]).toEqual([
        'schedule-trigger',
        target,
        'success',
      ]);
    });

    it.each(['pause', 'unpause', 'trigger'])(
      'refuses readers and services to %s, without asking Temporal',
      async action => {
        const app = await start([READ, READ_PAYLOADS]);
        const url = `${SCHEDULE}/${action}`;
        expect((await app.post(url).send({})).status).toBe(403);
        expect(audit.mock.calls).toEqual([
          [`schedule-${action}`, target, 'NotAllowedError'],
        ]);
        for (const [header, status] of [
          [mockCredentials.service.header(), 403],
          [mockCredentials.none.header(), 401],
        ] as const) {
          const response = await app
            .post(url)
            .set('Authorization', header)
            .send({});
          expect(response.status).toBe(status);
        }
        expect(getClient).not.toHaveBeenCalled();
      },
    );

    it('refuses a long note, and audits a failure', async () => {
      const app = await start();
      const long = await app
        .post(`${SCHEDULE}/pause`)
        .send({ note: 'x'.repeat(501) });
      expect(long.status).toBe(400);
      expect(service.patchSchedule).not.toHaveBeenCalled();

      service.patchSchedule.mockRejectedValue(
        Object.assign(new Error('gone'), {
          code: 5,
          details: 'gone',
          metadata: {},
        }),
      );
      const missing = await app.post(`${SCHEDULE}/pause`).send({});
      expect(missing.status).toBe(404);
      expect(audit).toHaveBeenLastCalledWith(
        'schedule-pause',
        target,
        'NotFoundError',
      );
    });
  });

  it.each([SCHEDULES, SCHEDULE])(
    'needs a sign-in and permission: %s',
    async url => {
      const app = await start([CONTROL]);
      const none = mockCredentials.none.header();
      expect((await app.get(url).set('Authorization', none)).status).toBe(401);
      expect((await app.get(url)).status).toBe(403);
    },
  );

  it('refuses a namespace that is not configured', async () => {
    getClient.mockRejectedValue(new InputError('not configured'));
    const app = await start();
    expect((await app.get(SCHEDULES)).status).toBe(400);
    expect((await app.post(`${SCHEDULE}/trigger`)).status).toBe(400);
  });
});
