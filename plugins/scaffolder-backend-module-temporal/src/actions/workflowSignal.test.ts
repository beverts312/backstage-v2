import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { WorkflowNotFoundError } from '@temporalio/client';
import type { ActionDeps } from '../startWorkflow';
import { createWorkflowSignalAction } from './workflowSignal';
import { createWorkflowSignalWithStartAction } from './workflowSignalWithStart';

/** dev/worker/workflowSignal.test.ts has the tests with a real server. */
function setup(
  createAction: (deps: ActionDeps) => { handler: (ctx: any) => unknown },
  allow: object[] = [{ namespace: 'default' }],
) {
  const sendSignal = jest.fn(async (..._: unknown[]) => {});
  const signalWithStart = jest.fn(async () => ({ signaledRunId: 'run-2' }));
  const describeWorkflow = jest.fn(
    async (): Promise<object> => ({
      type: 'greet',
      taskQueue: 'samples',
      runId: 'run-1',
      status: { name: 'RUNNING' },
      raw: {},
    }),
  );
  const getHandle = jest.fn((workflowId: string, _runId?: string) => ({
    describe: async () => ({ workflowId, ...(await describeWorkflow()) }),
    signal: sendSignal,
  }));
  const getClient = jest.fn(async () => ({
    workflow: { getHandle, signalWithStart },
  }));
  const action = createAction({
    config: new ConfigReader({ temporal: { scaffolder: { allow } } }),
    temporal: { getClient, getUiUrl: () => undefined } as any,
  });
  const logger = mockServices.logger.mock();
  const output = jest.fn();
  const run = async (input: object = {}, context: object = {}) =>
    action.handler({
      input: {
        namespace: 'default',
        workflowId: 'mine',
        signalName: 'approve',
        ...input,
      },
      task: { id: 'task-1' },
      logger,
      output,
      checkpoint: ({ fn }: { fn: () => unknown }) => fn(),
      ...context,
    });
  return {
    run,
    sendSignal,
    signalWithStart,
    describeWorkflow,
    getHandle,
    getClient,
    logger,
    output,
  };
}

const start = { taskQueue: 'samples', workflowType: 'greet' };

describe('temporal:workflow:signal', () => {
  it('signals the run that was checked', async () => {
    const { run, getHandle, sendSignal } = setup(createWorkflowSignalAction);
    await run({ args: ['a', { b: 1 }] });
    expect(getHandle.mock.calls).toEqual([
      ['mine', undefined],
      ['mine', 'run-1'],
    ]);
    expect(sendSignal.mock.calls).toEqual([['approve', 'a', { b: 1 }]]);
  });

  it('can signal a given run', async () => {
    const { run, getHandle } = setup(createWorkflowSignalAction);
    await run({ runId: 'run-0' });
    expect(getHandle).toHaveBeenCalledWith('mine', 'run-0');
  });

  it('says when the workflow ends just before', async () => {
    const { run, sendSignal } = setup(createWorkflowSignalAction);
    sendSignal.mockRejectedValue(
      new WorkflowNotFoundError('completed', 'mine', 'run-1'),
    );
    await expect(run()).rejects.toThrow(
      "Workflow 'mine' ended before it got the signal 'approve'",
    );
  });

  it('does not ask about workflows in a namespace without rules', async () => {
    const { run, getClient } = setup(createWorkflowSignalAction, [
      { namespace: 'other' },
    ]);
    await expect(run()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getClient).not.toHaveBeenCalled();
  });
});

describe('temporal:workflow:signalWithStart', () => {
  it('fails if a workflow that is not allowed got in between', async () => {
    const { run, describeWorkflow, output } = setup(
      createWorkflowSignalWithStartAction,
      [{ namespace: 'default', workflowType: 'greet' }],
    );
    describeWorkflow
      .mockRejectedValueOnce(new WorkflowNotFoundError('no', 'mine', undefined))
      .mockResolvedValue({
        type: 'payroll',
        taskQueue: 'samples',
        runId: 'run-2',
        status: { name: 'RUNNING' },
        raw: {},
      });
    await expect(run(start)).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(output).not.toHaveBeenCalled();
  });
});

describe.each([
  ['signal', createWorkflowSignalAction, 'args', {}],
  ['signalWithStart', createWorkflowSignalWithStartAction, 'signalArgs', start],
] as const)('temporal:workflow:%s', (_, createAction, argsName, more) => {
  it('does not contact Temporal in a dry run', async () => {
    const { run, getClient, output, logger } = setup(createAction);
    await run(more, { isDryRun: true });
    expect(getClient).not.toHaveBeenCalled();
    expect(output).toHaveBeenCalledWith('runId', 'dry-run');
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Dry run: would send the signal 'approve'/),
    );
  });

  it('refuses too much input', async () => {
    const { run, getClient } = setup(createAction);
    await expect(
      run({ ...more, [argsName]: ['x'.repeat(300_000)] }),
    ).rejects.toThrow(/limit/);
    expect(getClient).not.toHaveBeenCalled();
  });

  it('never logs the arguments', async () => {
    const { run, logger } = setup(createAction);
    const input = { ...more, [argsName]: ['hunter2'] };
    await run(input);
    await run(input, { isDryRun: true });
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('hunter2');
  });

  it('sends nothing when the task was cancelled', async () => {
    const { run, sendSignal, signalWithStart, describeWorkflow } =
      setup(createAction);
    const signal = AbortSignal.abort();
    await expect(run(more, { signal })).rejects.toThrow();
    describeWorkflow.mockRejectedValue(
      new WorkflowNotFoundError('no', 'mine', undefined),
    );
    await expect(run(more, { signal })).rejects.toThrow();
    expect(sendSignal).not.toHaveBeenCalled();
    expect(signalWithStart).not.toHaveBeenCalled();
  });
});
