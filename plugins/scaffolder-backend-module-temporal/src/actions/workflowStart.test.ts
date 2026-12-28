import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  ServiceError,
  WorkflowExecutionAlreadyStartedError,
} from '@temporalio/client';
import { createWorkflowStartAction } from './workflowStart';

const input = {
  namespace: 'default',
  taskQueue: 'samples',
  workflowType: 'greet',
  args: [{ name: 'hunter2' }],
};

/** What Temporal has: the workflow that `start` makes or finds. */
const running = {
  type: 'greet',
  taskQueue: 'samples',
  runId: 'run-1',
  status: { name: 'RUNNING' },
  raw: {},
};

function setup(allow: object[] = [{ namespace: 'default' }]) {
  const start = jest.fn(async (_type: string, _options: any) => ({
    firstExecutionRunId: 'run-1',
  }));
  const describeWorkflow = jest.fn(async () => running);
  const getHandle = jest.fn((workflowId: string, _runId?: string) => ({
    describe: async () => ({ workflowId, ...(await describeWorkflow()) }),
  }));
  const temporal = {
    getClient: jest.fn(async () => ({ workflow: { start, getHandle } } as any)),
    getUiUrl: jest.fn((...parts: (string | undefined)[]) =>
      ['http://ui', ...parts.filter(Boolean)].join('/'),
    ),
    getScheduleUiUrl: jest.fn(),
    listNamespaces: jest.fn(),
    getNamespace: jest.fn(),
  };
  const action = createWorkflowStartAction({
    config: new ConfigReader({ temporal: { scaffolder: { allow } } }),
    temporal,
  });
  const logger = mockServices.logger.mock();
  const run = async (overrides: object = {}, context: object = {}) => {
    const output: Record<string, unknown> = {};
    await action.handler({
      input: { ...input, ...overrides },
      task: { id: 'task-1' },
      step: { id: 'step-1' },
      user: { ref: 'user:default/ada' },
      templateInfo: { entityRef: 'template:default/hello' },
      logger,
      output: (name: string, value: unknown) => {
        output[name] = value;
      },
      ...context,
    } as any);
    return output;
  };
  return { run, start, getHandle, describeWorkflow, temporal, logger };
}

const alreadyStarted = () =>
  new WorkflowExecutionAlreadyStartedError('started', 'id', 'greet');

describe('temporal:workflow:start', () => {
  it('starts a workflow and outputs where it is', async () => {
    const { run, start, getHandle } = setup();
    const output = await run();
    expect(output).toEqual({
      workflowId: expect.stringMatching(
        /^backstage-task-1-step-1-[0-9a-f]{12}$/,
      ),
      runId: 'run-1',
      url: `http://ui/default/${output.workflowId}/run-1`,
    });
    expect(start).toHaveBeenCalledWith(
      'greet',
      expect.objectContaining({
        taskQueue: 'samples',
        workflowId: output.workflowId,
        args: input.args,
        workflowIdConflictPolicy: 'USE_EXISTING',
        workflowIdReusePolicy: 'ALLOW_DUPLICATE_FAILED_ONLY',
        memo: {
          'backstage.initiatedBy': 'user:default/ada',
          'backstage.template': 'template:default/hello',
          'backstage.taskId': 'task-1',
        },
      }),
    );
    expect(getHandle).toHaveBeenCalledWith(output.workflowId, 'run-1');
  });

  it('passes on the optional settings', async () => {
    const { run, start } = setup();
    await expect(
      run({
        workflowId: 'mine',
        memo: { ticket: 'X-1' },
        searchAttributes: { Team: 'sre', Urgent: true, Tags: ['a', 'b'] },
        workflowExecutionTimeout: '1 hour',
        idReusePolicy: 'ALLOW_DUPLICATE',
      }),
    ).resolves.toMatchObject({ workflowId: 'mine' });
    expect(start.mock.calls[0][1]).toMatchObject({
      workflowId: 'mine',
      memo: { ticket: 'X-1', 'backstage.taskId': 'task-1' },
      searchAttributes: { Team: ['sre'], Urgent: [true], Tags: ['a', 'b'] },
      workflowExecutionTimeout: '1 hour',
      workflowIdReusePolicy: 'ALLOW_DUPLICATE',
    });
  });

  it('uses the same ID for a retry, and another for other input', async () => {
    const { run } = setup();
    const { workflowId } = await run();
    await expect(run()).resolves.toMatchObject({ workflowId });
    const others = await Promise.all([
      run({ args: [{ name: 'other' }] }), // as in another `each` iteration
      run({}, { step: { id: 'step-2' } }),
      run({}, { task: { id: 'task-2' } }),
    ]);
    const ids = new Set([workflowId, ...others.map(o => o.workflowId)]);
    expect(ids.size).toBe(4);
  });

  it('takes the workflow that an earlier attempt completed', async () => {
    const { run, start, getHandle, describeWorkflow } = setup();
    start.mockRejectedValue(alreadyStarted());
    describeWorkflow.mockResolvedValue({
      ...running,
      runId: 'earlier',
      status: { name: 'COMPLETED' },
    });
    const output = await run();
    expect(output).toMatchObject({ runId: 'earlier' });
    expect(getHandle).toHaveBeenCalledWith(output.workflowId, undefined);
  });

  it.each([
    ['running', false],
    ['ended', true],
  ])(
    'refuses to join a %s workflow that is not allowed',
    async (_, hasEnded) => {
      const { run, start, describeWorkflow, logger } = setup([
        { namespace: 'default', workflowType: 'greet' },
      ]);
      if (hasEnded) start.mockRejectedValue(alreadyStarted());
      describeWorkflow.mockResolvedValue({ ...running, type: 'payroll' });
      await expect(run({ workflowId: 'payroll-1' })).rejects.toMatchObject({
        name: 'NotAllowedError',
      });
      expect(logger.info).not.toHaveBeenCalledWith(
        expect.stringContaining('run-1'),
      );
    },
  );

  it('refuses to join a workflow on a task queue that is not allowed', async () => {
    const { run, describeWorkflow } = setup([
      { namespace: 'default', taskQueue: 'samples' },
    ]);
    describeWorkflow.mockResolvedValue({ ...running, taskQueue: 'finance' });
    await expect(run({ workflowId: 'x' })).rejects.toThrow(/'finance'/);
  });

  it('refuses to join an allowed workflow of another type', async () => {
    const { run, describeWorkflow } = setup();
    describeWorkflow.mockResolvedValue({ ...running, type: 'other' });
    await expect(run({ workflowId: 'x' })).rejects.toThrow(
      "Workflow ID 'x' is in use by a workflow of type 'other', not 'greet'",
    );
  });

  it.each([
    ['a workflow without a rule', [], {}, /temporal\.scaffolder\.allow/],
    [
      'a reserved search attribute',
      undefined,
      { searchAttributes: { BackstageTemplate: 'x' } },
      /reserved/,
    ],
    [
      'a reserved memo key',
      undefined,
      { memo: { 'backstage.taskId': 'x' } },
      /reserved/,
    ],
    ['too much input', undefined, { args: ['x'.repeat(300_000)] }, /limit/],
  ])('refuses %s, also in a dry run', async (_, allow, overrides, message) => {
    const { run, temporal } = setup(allow);
    await expect(run(overrides)).rejects.toThrow(message);
    await expect(run(overrides, { isDryRun: true })).rejects.toThrow(message);
    expect(temporal.getClient).not.toHaveBeenCalled();
  });

  it('does not contact Temporal in a dry run', async () => {
    const { run, temporal, logger } = setup();
    await expect(run({}, { isDryRun: true })).resolves.toMatchObject({
      workflowId: expect.any(String),
      runId: 'dry-run',
      url: expect.any(String),
    });
    expect(temporal.getClient).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Dry run: would start .*'greet'.*'samples'/),
    );
  });

  it('never logs the arguments', async () => {
    const { run, logger } = setup();
    await run();
    await run({}, { isDryRun: true });
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('hunter2');
  });

  it('does not start when the task was cancelled', async () => {
    const { run, start } = setup();
    await expect(run({}, { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(start).not.toHaveBeenCalled();
  });

  it("shows Temporal's reason when it refuses", async () => {
    const { run, start } = setup();
    const cause = Object.assign(new Error('3 INVALID_ARGUMENT'), {
      code: 3,
      details: 'no mapping defined for search attribute Team',
      metadata: {},
    });
    start.mockRejectedValue(
      new ServiceError('Failed to start Workflow', { cause }),
    );
    await expect(run()).rejects.toThrow(
      'Temporal could not start the workflow: no mapping defined for search attribute Team',
    );
  });
});
