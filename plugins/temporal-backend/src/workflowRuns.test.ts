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
const at = (iso: string) => ({ seconds: Date.parse(iso) / 1000, nanos: 5e6 });

/** What Temporal says about a run, with a secret in every payload. */
const rawRun = (status: number, more: object = {}) => ({
  execution: { workflowId: 'a/b c', runId: 'run-1' },
  type: { name: 'greet' },
  taskQueue: 'samples',
  status,
  startTime: at('2026-12-01T10:00:00Z'),
  closeTime: status === 1 ? null : at('2026-12-01T10:01:00Z'),
  memo: {
    fields: {
      custom: json('SECRET'),
      'backstage.initiatedBy': json('user:default/alice'),
      'backstage.template': json('template:default/greet'),
      'backstage.taskId': json('task-1'),
    },
  },
  searchAttributes: { indexedFields: { Custom: json('SECRET') } },
  ...more,
});

const run = {
  workflowId: 'a/b c',
  runId: 'run-1',
  workflowType: 'greet',
  taskQueue: 'samples',
  startTime: '2026-12-01T10:00:00.005Z',
  closeTime: '2026-12-01T10:01:00.005Z',
};

const RUNS = '/api/temporal/namespaces/default/workflows';
const RUN = `${RUNS}/a%2Fb%20c/runs/run-1`;
const READ = 'temporal.workflow.read';
const READ_PAYLOADS = 'temporal.workflow.payload.read';

describe('workflow runs', () => {
  const service = {
    listWorkflowExecutions: jest.fn(),
    describeWorkflowExecution: jest.fn(),
    getWorkflowExecutionHistory: jest.fn(),
  };
  const getClient = jest.fn();
  const audit = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();
    getClient.mockResolvedValue({
      workflowService: service,
      withDeadline: (_: number, fn: () => unknown) => fn(),
    });
  });

  /** Has the first event of a run's history, and the last with the filter. */
  function mockHistory(first: object, close?: object) {
    service.getWorkflowExecutionHistory.mockImplementation(
      async ({ historyEventFilterType }) => ({
        history: { events: [historyEventFilterType === 2 ? close : first] },
      }),
    );
  }

  async function start(allowed = [READ, READ_PAYLOADS]) {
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
              getUiUrl: (...parts: string[]) => `ui:${parts.join('|')}`,
            } as unknown as TemporalClientService),
        }),
      ],
    });
    return request(server);
  }

  describe('list', () => {
    it('lists a page, without payloads', async () => {
      service.listWorkflowExecutions.mockResolvedValue({
        executions: [rawRun(1), rawRun(2)],
        nextPageToken: Buffer.from([0xfb, 0xff, 1]),
      });
      const app = await start([READ]);
      const { status, body, text } = await app.get(RUNS);
      expect(status).toBe(200);
      const { closeTime, ...open } = run;
      expect(body).toEqual({
        items: [
          { ...open, status: 'running' },
          { ...run, status: 'completed' },
        ],
        nextCursor: '-_8B',
      });
      expect(text).not.toContain('SECRET');
      expect(service.listWorkflowExecutions).toHaveBeenCalledWith({
        namespace: 'default',
        pageSize: 50,
        query: '',
      });
    });

    it('passes on filters and the cursor', async () => {
      service.listWorkflowExecutions.mockResolvedValue({
        executions: [],
        nextPageToken: new Uint8Array(),
      });
      const app = await start();
      const { body } = await app.get(RUNS).query({
        status: ['running', 'failed'],
        workflowType: "it's",
        limit: 2,
        cursor: '-_8B',
      });
      expect(body).toEqual({ items: [] });
      expect(service.listWorkflowExecutions).toHaveBeenCalledWith({
        namespace: 'default',
        pageSize: 2,
        query:
          "ExecutionStatus IN ('Running', 'Failed') AND WorkflowType = 'it''s'",
        nextPageToken: Buffer.from([0xfb, 0xff, 1]),
      });
      // One value is still a list.
      await app.get(RUNS).query({ status: 'failed' });
      expect(service.listWorkflowExecutions.mock.lastCall![0].query).toBe(
        "ExecutionStatus IN ('Failed')",
      );
    });

    it.each([
      { status: 'nope' },
      { limit: 101 },
      { query: 'WorkflowId = 1' },
      { workflowId: 'a\\b' },
    ])('refuses %j', async query => {
      const app = await start();
      expect((await app.get(RUNS).query(query)).status).toBe(400);
      expect(service.listWorkflowExecutions).not.toHaveBeenCalled();
    });
  });

  describe('detail', () => {
    it.each([
      [1, 'running'],
      [2, 'completed'],
      [3, 'failed'],
      [4, 'canceled'],
      [5, 'terminated'],
      [6, 'continued-as-new'],
      [7, 'timed-out'],
      [8, 'paused'],
    ])('knows status %d as %s', async (raw, status) => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(raw),
        pendingActivities: [],
      });
      mockHistory({}, {});
      const app = await start([READ]);
      const { body, text } = await app.get(RUN);
      expect(body).toMatchObject({
        status,
        initiator: {
          user: 'user:default/alice',
          template: 'template:default/greet',
          taskId: 'task-1',
        },
        pendingActivities: [],
        uiUrl: 'ui:default|a/b c|run-1',
      });
      expect(text).not.toContain('SECRET');
      expect(service.describeWorkflowExecution).toHaveBeenCalledWith({
        namespace: 'default',
        execution: { workflowId: 'a/b c', runId: 'run-1' },
      });
    });

    const failure = {
      message: 'Activity task failed',
      stackTrace: 'SECRET',
      cause: {
        message: 'No such host',
        applicationFailureInfo: {
          type: 'NetworkError',
          details: { payloads: [json('SECRET')] },
        },
      },
    };
    const failures = [
      { message: 'Activity task failed' },
      { message: 'No such host', type: 'NetworkError' },
    ];

    it('says why a run failed', async () => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(3),
        pendingActivities: [],
      });
      mockHistory({}, { workflowExecutionFailedEventAttributes: { failure } });
      const app = await start([READ]);
      const { body, text } = await app.get(RUN);
      expect(body.failure).toEqual(failures);
      expect(text).not.toContain('SECRET');
    });

    it('says why a run was terminated', async () => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(5),
        pendingActivities: [],
      });
      mockHistory(
        {},
        { workflowExecutionTerminatedEventAttributes: { reason: 'Stuck' } },
      );
      const app = await start([READ]);
      expect((await app.get(RUN)).body.failure).toEqual([{ message: 'Stuck' }]);
    });

    it('shows the parent and pending activities', async () => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(1, {
          memo: null,
          parentExecution: { workflowId: 'parent', runId: 'run-0' },
        }),
        pendingActivities: [
          {
            activityId: '1',
            activityType: { name: 'fetch' },
            state: 1,
            attempt: 3,
            maximumAttempts: 0,
            heartbeatDetails: { payloads: [json('SECRET')] },
            nextAttemptScheduleTime: at('2026-12-01T10:02:00Z'),
            lastFailure: failure,
          },
        ],
      });
      const app = await start([READ]);
      const { body, text } = await app.get(RUN);
      expect(body.parent).toEqual({ workflowId: 'parent', runId: 'run-0' });
      expect(body.initiator).toBeUndefined();
      expect(body.pendingActivities).toEqual([
        {
          activityId: '1',
          activityType: 'fetch',
          state: 'scheduled',
          attempt: 3,
          nextAttemptTime: '2026-12-01T10:02:00.005Z',
          lastFailure: failures,
        },
      ]);
      expect(text).not.toContain('SECRET');
    });
  });

  describe('payloads', () => {
    const started = {
      workflowExecutionStartedEventAttributes: {
        input: { payloads: [json({ name: 'Ada' }), json(null)] },
      },
    };
    const payload = (value: unknown) => ({
      encoding: 'json/plain',
      sizeBytes: JSON.stringify(value).length,
      value,
    });
    const target = {
      namespace: 'default',
      workflowId: 'a/b c',
      runId: 'run-1',
    };

    it('gives the input, result and custom memo, and audits that', async () => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(2),
      });
      mockHistory(started, {
        workflowExecutionCompletedEventAttributes: {
          result: { payloads: [json('Hello')] },
        },
      });
      const app = await start();
      const response = await app.get(`${RUN}/payloads`);
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        input: [payload({ name: 'Ada' }), payload(null)],
        result: [payload('Hello')],
        memo: { custom: payload('SECRET') },
      });
      expect(audit.mock.calls).toEqual([
        ['workflow-payload-read', target, 'success'],
      ]);
    });

    it('has no result while the run is open', async () => {
      service.describeWorkflowExecution.mockResolvedValue({
        workflowExecutionInfo: rawRun(1),
      });
      mockHistory(started);
      const app = await start();
      const { body } = await app.get(`${RUN}/payloads`);
      expect(body.input).toHaveLength(2);
      expect(body).not.toHaveProperty('result');
    });

    it('refuses readers and services, and audits a refused user', async () => {
      const app = await start([READ]);
      expect((await app.get(`${RUN}/payloads`)).status).toBe(403);
      expect(audit.mock.calls).toEqual([
        ['workflow-payload-read', target, 'NotAllowedError'],
      ]);
      const asService = await app
        .get(`${RUN}/payloads`)
        .set('Authorization', mockCredentials.service.header());
      expect(asService.status).toBe(403);
      expect(getClient).not.toHaveBeenCalled();
    });
  });

  describe('access and errors', () => {
    it.each([RUNS, RUN])('needs a sign-in and permission: %s', async url => {
      const app = await start(['temporal.namespace.read']);
      const none = mockCredentials.none.header();
      expect((await app.get(url).set('Authorization', none)).status).toBe(401);
      expect((await app.get(url)).status).toBe(403);
      expect(getClient).not.toHaveBeenCalled();
    });

    const grpc = (code: number, details: string) =>
      Object.assign(new Error(details), { code, details, metadata: {} });

    it.each([
      ['a namespace that is not configured', new InputError('no'), 400],
      ['a bad run ID', grpc(3, 'Invalid RunId.'), 400],
      ['a missing run', grpc(5, 'not found'), 404],
      ['a cluster that is down', grpc(14, 'connect 10.0.0.1:7233'), 503],
      ['anything else', new Error('connect 10.0.0.1:7233'), 503],
    ])('handles %s', async (_, error, expected) => {
      service.describeWorkflowExecution.mockRejectedValue(error);
      const app = await start();
      const { status, body } = await app.get(RUN);
      expect(status).toBe(expected);
      expect(body.error.message).not.toContain('10.0.0.1');
    });
  });
});
