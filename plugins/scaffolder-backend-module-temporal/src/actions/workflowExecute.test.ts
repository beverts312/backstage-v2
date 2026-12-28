import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { WorkflowFailedError, WorkflowNotFoundError } from '@temporalio/client';
import { ActivityFailure, ApplicationFailure } from '@temporalio/common';
import { createWorkflowExecuteAction } from './workflowExecute';

/** dev/worker/workflowExecute.test.ts has the tests with a real server. */
function setup() {
  const result = jest.fn(async (): Promise<unknown> => 'done');
  const cancel = jest.fn(async () => {});
  const query = jest.fn(async (): Promise<unknown> => undefined);
  const start = jest.fn(async () => ({ firstExecutionRunId: 'run-1' }));
  const getHandle = jest.fn((workflowId: unknown, ..._: unknown[]) => ({
    result,
    cancel,
    query,
    describe: async () => ({
      workflowId,
      type: 'greet',
      taskQueue: 'samples',
      runId: 'run-2',
      status: { name: 'RUNNING' },
      raw: { workflowExecutionInfo: { firstRunId: 'run-1' } },
    }),
  }));
  const getClient = jest.fn(async () => ({
    workflow: { start, getHandle },
    withAbortSignal: (_: unknown, fn: () => unknown) => fn(),
    withDeadline: (_: unknown, fn: () => unknown) => fn(),
  }));
  const action = createWorkflowExecuteAction({
    config: new ConfigReader({
      temporal: { scaffolder: { allow: [{ namespace: 'default' }] } },
    }),
    temporal: { getClient, getUiUrl: () => 'http://ui' } as any,
  });
  const output = jest.fn();
  const run = async (input: object = {}, context: object = {}) =>
    action.handler({
      input: {
        namespace: 'default',
        taskQueue: 'samples',
        workflowType: 'greet',
        workflowId: 'mine',
        ...input,
      },
      task: { id: 'task-1' },
      logger: mockServices.logger.mock(),
      output,
      ...context,
    } as any);
  return { run, result, cancel, query, start, getHandle, getClient, output };
}

const never = () => new Promise(() => {});

describe('temporal:workflow:execute', () => {
  it('does not start or wait in a dry run', async () => {
    const { run, getClient, output } = setup();
    await run({}, { isDryRun: true });
    expect(getClient).not.toHaveBeenCalled();
    expect(output.mock.calls).toEqual([
      ['workflowId', 'mine'],
      ['runId', 'dry-run'],
      ['url', 'http://ui'],
    ]);
  });

  it.each([
    { timeout: 'soon' },
    { timeout: '0s' },
    { timeout: '-5m' },
    { timeout: '30 days' }, // longer than a timer can be
    { progressInterval: '10ms' },
  ])('refuses %j before it starts, also in a dry run', async input => {
    const { run, getClient } = setup();
    await expect(run(input)).rejects.toThrow(/^Invalid /);
    await expect(run(input, { isDryRun: true })).rejects.toThrow(/^Invalid /);
    expect(getClient).not.toHaveBeenCalled();
  });

  it('shows the causes of a failure', async () => {
    const { run, result } = setup();
    const activityFailure = new ActivityFailure(
      'Activity task failed',
      'createBucket',
      '1',
      'MAXIMUM_ATTEMPTS_REACHED',
      'worker',
      ApplicationFailure.create({ message: 'The name is taken' }),
    );
    result.mockRejectedValue(
      new WorkflowFailedError(
        'Workflow execution failed',
        activityFailure,
        'NON_RETRYABLE_FAILURE',
      ),
    );
    await expect(run()).rejects.toThrow(
      "Workflow 'mine' failed: Activity task failed: The name is taken",
    );
  });

  it('shortens long progress in the log', async () => {
    const { run, result, query } = setup();
    const logger = mockServices.logger.mock();
    query.mockResolvedValue('x'.repeat(5000));
    result.mockImplementation(
      () => new Promise(resolve => setImmediate(() => resolve('done'))),
    );
    await run({ progressQuery: 'progress' }, { logger });
    expect(logger.info).toHaveBeenCalledWith(`Progress: ${'x'.repeat(1000)}`);
  });

  it('says when it lost the connection', async () => {
    const { run, result, cancel } = setup();
    result.mockRejectedValue(new Error('unavailable'));
    await expect(run()).rejects.toThrow(
      /'mine', which may still be running: unavailable$/,
    );
    expect(cancel).not.toHaveBeenCalled();
  });

  it('cancels the whole workflow, also if the task was cancelled while it started', async () => {
    const { run, start, result, cancel, getHandle } = setup();
    const abort = new AbortController();
    result.mockImplementation(never);
    start.mockImplementation(async () => {
      abort.abort();
      return { firstExecutionRunId: 'run-1' };
    });
    await expect(run({}, { signal: abort.signal })).rejects.toThrow(
      /and so was workflow 'mine'/,
    );
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(getHandle).toHaveBeenLastCalledWith('mine', undefined, {
      firstExecutionRunId: 'run-1',
    });
  });

  it.each([
    [new WorkflowNotFoundError('gone', 'mine', undefined), /and so was/],
    [new Error('unavailable'), /could not be, .*still.*\(unavailable\)/],
  ])('handles a cancel that fails with %s', async (error, message) => {
    const { run, result, cancel } = setup();
    const abort = new AbortController();
    result.mockImplementation(() => {
      abort.abort();
      return never();
    });
    cancel.mockRejectedValue(error);
    await expect(run({}, { signal: abort.signal })).rejects.toThrow(message);
  });

  it('does not cancel a workflow after its step', async () => {
    const { run, cancel, output } = setup();
    const abort = new AbortController();
    await run({}, { signal: abort.signal });
    expect(output).toHaveBeenCalledWith('result', 'done');
    // The signal is for the whole task, so a later step can still abort it.
    abort.abort();
    await new Promise(resolve => setImmediate(resolve));
    expect(cancel).not.toHaveBeenCalled();
  });
});
