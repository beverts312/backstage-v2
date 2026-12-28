import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import type { ActionDeps } from '../startWorkflow';
import { createWorkflowQueryAction } from './workflowQuery';
import { createWorkflowUpdateAction } from './workflowUpdate';

/** dev/worker/workflowQueryUpdate.test.ts has the tests with a real server. */
function setup(
  createAction: (deps: ActionDeps) => { handler: (ctx: any) => unknown },
  allow: object[] = [{ namespace: 'default' }],
) {
  const send = jest.fn(async (..._: any[]): Promise<unknown> => 'done');
  const getHandle = jest.fn((workflowId: string, _runId?: string) => ({
    describe: async () => ({
      workflowId,
      type: 'greet',
      taskQueue: 'samples',
      runId: 'run-1',
    }),
    query: send,
    executeUpdate: send,
  }));
  const getClient = jest.fn(async () => ({
    workflow: { getHandle },
    withAbortSignal: (_: unknown, fn: () => unknown) => fn(),
  }));
  const action = createAction({
    config: new ConfigReader({ temporal: { scaffolder: { allow } } }),
    temporal: { getClient } as any,
  });
  const logger = mockServices.logger.mock();
  const output = jest.fn();
  const run = async (input: object = {}, context: object = {}) =>
    action.handler({
      input: {
        namespace: 'default',
        workflowId: 'mine',
        queryName: 'status',
        updateName: 'status',
        ...input,
      },
      task: { id: 'task-1' },
      step: { id: 'step-1' },
      logger,
      output,
      ...context,
    });
  return { run, send, getHandle, getClient, logger, output };
}

const never = () => new Promise(() => {});

describe('temporal:workflow:update', () => {
  const idOf = (send: jest.Mock, call: number) =>
    send.mock.calls[call][1].updateId;

  it('uses the same ID for a retry, and another for other input', async () => {
    const { run, send } = setup(createWorkflowUpdateAction);
    await run({ args: ['a'] });
    await run({ args: ['a'] });
    await run({ args: ['b'] });
    await run({ args: ['a'] }, { task: { id: 'task-2' } });
    await run({ args: ['a'], updateId: 'own' });
    expect(idOf(send, 0)).toMatch(/^backstage-task-1-step-1-[0-9a-f]{12}$/);
    expect(idOf(send, 1)).toBe(idOf(send, 0));
    expect(new Set([0, 2, 3, 4].map(i => idOf(send, i))).size).toBe(4);
    expect(idOf(send, 4)).toBe('own');
  });

  it('stops waiting after the timeout', async () => {
    const { run, send } = setup(createWorkflowUpdateAction);
    send.mockImplementation(never);
    await expect(run({ timeout: '1s' })).rejects.toThrow(
      "The update 'status' of workflow 'mine' did not finish within 1s. It may still happen",
    );
  });

  it('refuses a wrong timeout before it sends anything', async () => {
    const { run, getClient } = setup(createWorkflowUpdateAction);
    await expect(run({ timeout: 'soon' })).rejects.toThrow(/^Invalid timeout/);
    expect(getClient).not.toHaveBeenCalled();
  });
});

describe('temporal:workflow:query', () => {
  it('says when nothing answers', async () => {
    const { run, send } = setup(createWorkflowQueryAction);
    send.mockRejectedValue(new Error('no poller'));
    await expect(run()).rejects.toThrow(
      "Workflow 'mine' did not answer the query 'status': no poller",
    );
  });

  it('can query a given run', async () => {
    const { run, getHandle } = setup(createWorkflowQueryAction);
    await run({ runId: 'run-0' });
    expect(getHandle).toHaveBeenCalledWith('mine', 'run-0');
  });
});

describe.each([
  ['query', createWorkflowQueryAction],
  ['update', createWorkflowUpdateAction],
] as const)('temporal:workflow:%s', (_, createAction) => {
  it('goes to the run that was checked', async () => {
    const { run, getHandle, output } = setup(createAction);
    await run();
    expect(getHandle).toHaveBeenLastCalledWith('mine', 'run-1');
    expect(output.mock.calls).toEqual([['result', 'done']]);
  });

  it('does not contact Temporal in a dry run', async () => {
    const { run, getClient, output, logger } = setup(createAction);
    await run({}, { isDryRun: true });
    expect(getClient).not.toHaveBeenCalled();
    expect(output).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Dry run: would send .*'status'/),
    );
  });

  it('refuses too much input, and a namespace without rules', async () => {
    const { run, getClient } = setup(createAction);
    await expect(run({ args: ['x'.repeat(300_000)] })).rejects.toThrow(/limit/);
    await expect(run({ namespace: 'other' })).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(getClient).not.toHaveBeenCalled();
  });

  it('never logs the arguments or the result', async () => {
    const { run, send, logger } = setup(createAction);
    send.mockResolvedValue('hunter3');
    await run({ args: ['hunter2'] });
    await run({ args: ['hunter2'] }, { isDryRun: true });
    expect(JSON.stringify(logger.info.mock.calls)).not.toMatch(/hunter/);
  });

  it('stops waiting when the task is cancelled', async () => {
    const { run, send } = setup(createAction);
    const abort = new AbortController();
    send.mockImplementation(() => {
      abort.abort();
      return never();
    });
    await expect(run({}, { signal: abort.signal })).rejects.toThrow(
      /^The task was cancelled/,
    );
  });
});
