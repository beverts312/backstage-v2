import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { createWorkflowExecuteAction } from '../../src/actions/workflowExecute';
import * as activities from './activities';
import { bundleWorkflows } from './bundleWorkflows';

jest.setTimeout(60_000);

/** The action against a real server and the sample workflows. */
describe('temporal:workflow:execute', () => {
  const taskQueue = 'samples';
  let env: TestWorkflowEnvironment;
  let worker: Worker;
  let running: Promise<void>;
  let tasks = 0;

  beforeAll(async () => {
    const [created, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflows(),
    ]);
    env = created;
    worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue,
      workflowBundle,
      activities,
      maxHeartbeatThrottleInterval: 100,
    });
    running = worker.run();
  });
  afterAll(async () => {
    worker?.shutdown();
    await running;
    await env?.teardown();
  });

  function setup(
    input: { workflowType: string } & Record<string, unknown>,
    allow: object[] = [{ namespace: 'default' }],
  ) {
    tasks += 1;
    const action = createWorkflowExecuteAction({
      config: new ConfigReader({ temporal: { scaffolder: { allow } } }),
      temporal: {
        getClient: async () => env.client,
        getUiUrl: (_: string, id: string) => `http://ui/${id}`,
      } as any,
    });
    const logger = mockServices.logger.mock();
    const output: Record<string, any> = {};
    const abort = new AbortController();
    const run = () =>
      action.handler({
        input: { namespace: 'default', taskQueue, ...input },
        task: { id: `task-${tasks}` },
        step: { id: 'step' },
        signal: abort.signal,
        logger,
        output: (name: string, value: unknown) => {
          output[name] = value;
        },
      } as any) as Promise<void>;
    const status = async (workflowId: string = output.workflowId) =>
      (await env.client.workflow.getHandle(workflowId).describe()).status.name;
    return { run, output, logger, abort, status };
  }

  async function until(check: () => Promise<boolean> | boolean) {
    while (!(await check())) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  const slow = {
    workflowType: 'provision',
    args: [{ name: 'shop', secondsPerStep: 600 }],
  };

  it('outputs the result, also when it runs again', async () => {
    const { run, output } = setup({
      workflowType: 'greet',
      args: [{ name: 'Ada' }],
    });
    await run();
    expect(output).toEqual({
      workflowId: expect.any(String),
      runId: expect.any(String),
      url: `http://ui/${output.workflowId}`,
      result: 'Hello, Ada!',
    });
    const first = { ...output };
    delete output.result;
    await run();
    expect(output).toEqual(first);
  });

  it('writes the progress to the log', async () => {
    const { run, output, logger } = setup({
      workflowType: 'provision',
      args: [{ name: 'shop', secondsPerStep: 2 }],
      progressQuery: 'progress',
      progressInterval: '1s',
    });
    await run();
    expect(output.result).toMatchObject({ name: 'shop' });
    const lines = logger.info.mock.calls
      .map(([message]) => message)
      .filter(message => message.startsWith('Progress: '));
    expect(lines).toContain(
      'Progress: {"completed":1,"total":3,"current":"database"}',
    );
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('says once that the query does not exist, and goes on', async () => {
    const { run, output, logger } = setup({
      workflowType: 'provision',
      args: [{ name: 'shop', secondsPerStep: 1 }],
      progressQuery: 'nope',
      progressInterval: '1s',
    });
    await run();
    expect(output.result).toBeDefined();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/^Could not get the progress: .*nope/),
    );
  });

  it('fails with why the workflow failed', async () => {
    const { run, output } = setup({ workflowType: 'awaitApproval' });
    await expect(run()).rejects.toThrow(
      /^Workflow '.*' failed: Nobody approved or rejected this within a day$/,
    );
    // To still find it.
    expect(output.url).toBeDefined();
  });

  it('leaves the workflow running after a timeout', async () => {
    const { run, output, logger, status } = setup({ ...slow, timeout: '1s' });
    await expect(run()).rejects.toThrow(
      /did not finish in time. It is still running: http:\/\/ui\//,
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(output.url),
    );
    await expect(status()).resolves.toBe('RUNNING');
    await env.client.workflow.getHandle(output.workflowId).terminate();
  });

  it('cancels the workflow with the task', async () => {
    const { run, output, abort, status } = setup(slow);
    const done = run();
    await until(() => !!output.workflowId);
    abort.abort();
    await expect(done).rejects.toThrow(/The task was cancelled, and so was/);
    await until(async () => (await status()) === 'CANCELLED');
  });

  it('can leave the workflow running when the task is cancelled', async () => {
    const { run, output, abort, status } = setup({
      ...slow,
      cancelOnAbort: false,
    });
    const done = run();
    await until(() => !!output.workflowId);
    abort.abort();
    await expect(done).rejects.toThrow(/The task was cancelled. .* goes on/);
    await expect(status()).resolves.toBe('RUNNING');
    await env.client.workflow.getHandle(output.workflowId).terminate();
  });

  it('refuses to join a workflow that is not allowed, and leaves it alone', async () => {
    const handle = await env.client.workflow.start('provision', {
      taskQueue,
      workflowId: 'not-yours',
      args: slow.args,
    });
    const { run, output, abort, status } = setup(
      {
        workflowType: 'greet',
        workflowId: 'not-yours',
        progressQuery: 'progress',
      },
      [{ namespace: 'default', workflowType: 'greet' }],
    );
    await expect(run()).rejects.toMatchObject({ name: 'NotAllowedError' });
    abort.abort();
    expect(output).toEqual({});
    await expect(status('not-yours')).resolves.toBe('RUNNING');
    const { raw } = await handle.describe();
    expect(raw.workflowExtendedInfo?.cancelRequested).toBeFalsy();
    await handle.terminate();
  });
});
