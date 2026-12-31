import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { registerTemporalActions } from './actions';
import { TemporalController } from './TemporalController';

const ADMIN = mockCredentials.user('user:default/admin');
const READER = mockCredentials.user('user:default/reader');
const BOB = mockCredentials.user('user:default/bob');
const SERVICE = mockCredentials.service();

const READER_PERMISSIONS = [
  'temporal.namespace.read',
  'temporal.workflow.read',
  'temporal.schedule.read',
];

const json = (value: unknown) => ({
  metadata: { encoding: Buffer.from('json/plain') },
  data: Buffer.from(JSON.stringify(value)),
});
const at = (iso: string) => ({ seconds: Date.parse(iso) / 1000, nanos: 0 });

const RUN = { namespace: 'default', workflowId: 'greet-1', runId: 'run-1' };
const SCHEDULE = { namespace: 'default', scheduleId: 'nightly' };

/** With a secret in every payload that Temporal has for a run. */
const rawRun = {
  execution: { workflowId: 'greet-1', runId: 'run-1' },
  type: { name: 'greet' },
  taskQueue: 'samples',
  status: 3,
  startTime: at('2026-12-01T10:00:00Z'),
  closeTime: at('2026-12-01T10:01:00Z'),
  memo: {
    fields: {
      custom: json('SECRET'),
      'backstage.initiatedBy': json('user:default/alice'),
    },
  },
  searchAttributes: { indexedFields: { Custom: json('SECRET') } },
};
const run = {
  workflowId: 'greet-1',
  runId: 'run-1',
  workflowType: 'greet',
  status: 'failed',
  taskQueue: 'samples',
  startTime: '2026-12-01T10:00:00.000Z',
  closeTime: '2026-12-01T10:01:00.000Z',
};
const failure = {
  message: 'No such host',
  stackTrace: 'SECRET',
  applicationFailureInfo: {
    type: 'NetworkError',
    details: { payloads: [json('SECRET')] },
  },
};
const startWorkflow = {
  workflowId: 'nightly',
  workflowType: { name: 'greet' },
  taskQueue: { name: 'samples' },
  input: { payloads: [json('SECRET')] },
};
const spec = {
  interval: [{ interval: { seconds: 7200 } }],
  structuredCalendar: [],
};
const memo = { fields: { custom: json('SECRET') } };

describe('Temporal actions', () => {
  const service = {
    listWorkflowExecutions: jest.fn(),
    describeWorkflowExecution: jest.fn(),
    getWorkflowExecutionHistory: jest.fn(),
    listSchedules: jest.fn(),
    describeSchedule: jest.fn(),
  };
  const getClient = jest.fn();
  const listNamespaces = jest.fn();
  const audit = jest.fn();
  const registry = () => {
    const actionsRegistry = actionsRegistryServiceMock();
    const controller = new TemporalController({
      auditor: mockServices.auditor.mock({
        createEvent: async ({ eventId, meta, request }: any) => ({
          success: async () => audit(eventId, meta, request, 'success'),
          fail: async ({ error }: any) =>
            audit(eventId, meta, request, error.name),
        }),
      }),
      auth: mockServices.auth(),
      logger: mockServices.logger.mock(),
      permissions: mockServices.permissions.mock({
        // Like the app's policy, and the real service allows services anything.
        authorize: async (requests: any[], { credentials }: any) =>
          requests.map(({ permission }) => {
            const { type, userEntityRef: user } = credentials.principal;
            const allowed =
              type === 'service' ||
              user === ADMIN.principal.userEntityRef ||
              (user === READER.principal.userEntityRef &&
                READER_PERMISSIONS.includes(permission.name));
            return {
              result: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
            };
          }) as any,
      }),
      temporal: {
        getClient,
        listNamespaces,
        getUiUrl: () => 'http://ui/run',
        getScheduleUiUrl: () => 'http://ui/schedule',
      } as unknown as TemporalClientService,
    });
    registerTemporalActions({ actionsRegistry, controller });
    return actionsRegistry;
  };
  const invoke = async (
    name: string,
    input: object,
    credentials: typeof ADMIN | typeof SERVICE = READER,
  ): Promise<any> => {
    const { output } = await registry().invoke({
      id: `test:${name}`,
      input: input as any,
      credentials,
    });
    return output;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    getClient.mockResolvedValue({
      workflowService: service,
      withDeadline: (_: number, fn: () => unknown) => fn(),
    });
    listNamespaces.mockResolvedValue({
      connections: [{ name: 'local' }, { name: 'down', error: 'unavailable' }],
      namespaces: [
        { name: 'default', connection: 'local', state: 'registered' },
        { name: 'payments', connection: 'down', error: 'unavailable' },
      ],
    });
    service.listWorkflowExecutions.mockResolvedValue({
      executions: [rawRun],
      nextPageToken: Buffer.from([0xfb, 0xff, 1]),
    });
    service.describeWorkflowExecution.mockResolvedValue({
      workflowExecutionInfo: rawRun,
      pendingActivities: [
        {
          activityId: '1',
          activityType: { name: 'fetch' },
          state: 1,
          attempt: 3,
          heartbeatDetails: { payloads: [json('SECRET')] },
          lastFailure: failure,
        },
      ],
    });
    service.getWorkflowExecutionHistory.mockImplementation(
      async ({ historyEventFilterType }) => ({
        history: {
          events: [
            historyEventFilterType
              ? { workflowExecutionFailedEventAttributes: { failure } }
              : {
                  workflowExecutionStartedEventAttributes: {
                    input: { payloads: [json({ token: 'SECRET' })] },
                  },
                },
          ],
        },
      }),
    );
    service.listSchedules.mockResolvedValue({
      schedules: [
        {
          scheduleId: 'nightly',
          memo,
          info: { spec, workflowType: { name: 'greet' }, paused: false },
        },
      ],
    });
    service.describeSchedule.mockResolvedValue({
      schedule: {
        spec,
        action: { startWorkflow },
        state: { paused: true, notes: 'Broken' },
      },
      info: { actionCount: 4 },
      memo,
    });
  });

  const reads: Array<[string, object, object]> = [
    [
      'list-namespaces',
      {},
      {
        connections: [
          { name: 'local' },
          { name: 'down', error: 'unavailable' },
        ],
        items: [
          { name: 'default', connection: 'local', state: 'registered' },
          { name: 'payments', connection: 'down', error: 'unavailable' },
        ],
      },
    ],
    [
      'list-workflow-runs',
      { namespace: 'default' },
      { items: [run], nextCursor: '-_8B' },
    ],
    [
      'get-workflow-run',
      RUN,
      {
        ...run,
        initiator: { user: 'user:default/alice' },
        failure: [{ message: 'No such host', type: 'NetworkError' }],
        pendingActivities: [
          {
            activityId: '1',
            activityType: 'fetch',
            state: 'scheduled',
            attempt: 3,
            lastFailure: [{ message: 'No such host', type: 'NetworkError' }],
          },
        ],
        uiUrl: 'http://ui/run',
      },
    ],
    [
      'list-schedules',
      { namespace: 'default' },
      {
        items: [
          expect.objectContaining({
            scheduleId: 'nightly',
            workflowType: 'greet',
            paused: false,
          }),
        ],
      },
    ],
    [
      'get-schedule',
      SCHEDULE,
      expect.objectContaining({
        scheduleId: 'nightly',
        workflowType: 'greet',
        paused: true,
        note: 'Broken',
        overlapPolicy: 'skip',
        runCount: 4,
        spec: expect.objectContaining({ intervals: [{ everySeconds: 7200 }] }),
      }),
    ],
  ];

  it.each(reads)('%s is for readers, without payloads', async (...args) => {
    const [name, input, expected] = args;
    const output = await invoke(name, input);
    expect(output).toEqual(expected);
    expect(JSON.stringify(output)).not.toContain('SECRET');
    expect(audit).not.toHaveBeenCalled();
  });

  it.each(reads)('%s is denied to others', async (name, input) => {
    await expect(invoke(name, input, BOB)).rejects.toMatchObject({
      name: 'NotAllowedError',
      message: expect.stringMatching(/^Not allowed: temporal\./),
    });
    expect(getClient).not.toHaveBeenCalled();
    expect(listNamespaces).not.toHaveBeenCalled();
  });

  it('passes on filters and the cursor', async () => {
    await invoke('list-workflow-runs', {
      namespace: 'default',
      status: ['running', 'failed'],
      scheduleId: 'nightly',
      limit: 2,
      cursor: '-_8B',
    });
    expect(service.listWorkflowExecutions).toHaveBeenCalledWith({
      namespace: 'default',
      pageSize: 2,
      query:
        "ExecutionStatus IN ('Running', 'Failed') AND TemporalScheduledById = 'nightly'",
      nextPageToken: Buffer.from([0xfb, 0xff, 1]),
    });
  });

  it.each([
    { status: ['nope'] },
    { limit: 101 },
    { limit: 0 },
    { startedAfter: 'yesterday' },
  ])('refuses the filter %j', async filter => {
    await expect(
      invoke('list-workflow-runs', { namespace: 'default', ...filter }),
    ).rejects.toMatchObject({ name: 'InputError' });
    expect(service.listWorkflowExecutions).not.toHaveBeenCalled();
  });

  describe('get-workflow-run-payloads', () => {
    const NAME = 'get-workflow-run-payloads';
    const EVENT = 'workflow-payload-read';

    it('gives them to an admin, and audits who that was', async () => {
      const output = await invoke(NAME, RUN, ADMIN);
      expect(output).toEqual({
        input: [
          {
            encoding: 'json/plain',
            sizeBytes: 18,
            value: { token: 'SECRET' },
          },
        ],
        memo: {
          custom: { encoding: 'json/plain', sizeBytes: 8, value: 'SECRET' },
        },
      });
      expect(audit.mock.calls).toEqual([
        [EVENT, { ...RUN, user: 'user:default/admin' }, undefined, 'success'],
      ]);
    });

    it.each([
      ['a reader', READER, { user: 'user:default/reader' }],
      ['someone without access', BOB, { user: 'user:default/bob' }],
      ['a static token', SERVICE, {}],
    ])('refuses %s, and audits that', async (_, credentials, who) => {
      await expect(invoke(NAME, RUN, credentials)).rejects.toMatchObject({
        name: 'NotAllowedError',
      });
      expect(audit.mock.calls).toEqual([
        [EVENT, { ...RUN, ...who }, undefined, 'NotAllowedError'],
      ]);
      expect(getClient).not.toHaveBeenCalled();
    });
  });

  it('are all marked as only reading', async () => {
    const { actions } = await registry().list();
    expect(actions).toHaveLength(6);
    for (const { attributes } of actions) {
      expect(attributes).toMatchObject({ readOnly: true, destructive: false });
    }
  });
});
