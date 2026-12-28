import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { WorkflowHandle } from '@temporalio/client';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import * as activities from './activities';

jest.setTimeout(60_000);

/** Bundle in a new process: Temporal's bundler can't run inside Jest. */
async function bundleWorkflows() {
  const out = join(tmpdir(), `sample-workflows-${process.pid}.js`);
  const script = `
    const { bundleWorkflowCode } = require('@temporalio/worker');
    const [workflowsPath, out] = process.argv.slice(1);
    bundleWorkflowCode({ workflowsPath }).then(({ code }) =>
      require('node:fs').writeFileSync(out, code));`;
  await promisify(execFile)(
    process.execPath,
    ['-e', script, require.resolve('./workflows/index.ts'), out],
    { cwd: __dirname },
  );
  const code = await readFile(out, 'utf8');
  await rm(out);
  return { code };
}

describe('sample workflows', () => {
  let env: TestWorkflowEnvironment;
  let workflowBundle: { code: string };
  let runs = 0;

  beforeAll(async () => {
    [env, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflows(),
    ]);
  });
  afterAll(() => env?.teardown());

  /** Start a workflow and run `fn` while a worker is up. */
  async function withWorkflow<T>(
    type: string,
    args: unknown[],
    fn: (handle: WorkflowHandle) => Promise<T>,
  ): Promise<T> {
    runs += 1;
    const taskQueue = `samples-${runs}`;
    const worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue,
      workflowBundle,
      activities,
      maxHeartbeatThrottleInterval: 100,
    });
    return worker.runUntil(async () =>
      fn(
        await env.client.workflow.start(type, {
          taskQueue,
          workflowId: `run-${runs}`,
          args,
        }),
      ),
    );
  }

  it.each([
    [[{ name: 'Ada' }], 'Hello, Ada!'],
    [[], 'Hello, world!'],
  ])('greets %j', async (args, expected) => {
    await expect(withWorkflow('greet', args, h => h.result())).resolves.toBe(
      expected,
    );
  });

  it('provisions and reports progress', async () => {
    await withWorkflow(
      'provision',
      [{ name: 'shop', secondsPerStep: 1 }],
      async handle => {
        await expect(handle.query('progress')).resolves.toMatchObject({
          total: 3,
        });
        await expect(handle.result()).resolves.toEqual({
          name: 'shop',
          created: ['network', 'database', 'service'],
        });
        await expect(handle.query('progress')).resolves.toEqual({
          completed: 3,
          total: 3,
        });
      },
    );
  });

  it('can be cancelled while provisioning', async () => {
    await withWorkflow(
      'provision',
      [{ name: 'shop', secondsPerStep: 600 }],
      async handle => {
        await handle.cancel();
        await expect(handle.result()).rejects.toMatchObject({
          cause: { name: 'CancelledFailure' },
        });
      },
    );
  });

  it.each([
    ['approve', true],
    ['reject', false],
  ])('waits for %s', async (signal, approved) => {
    await withWorkflow('awaitApproval', [], async handle => {
      await handle.signal(signal, { by: 'user:default/ada' });
      await expect(handle.result()).resolves.toEqual({
        approved,
        by: 'user:default/ada',
      });
    });
  });

  it('gives up without a decision', async () => {
    await expect(
      withWorkflow('awaitApproval', [], h => h.result()),
    ).rejects.toMatchObject({ cause: { type: 'ApprovalTimeout' } });
  });

  it('renames, but not to an empty name', async () => {
    await withWorkflow('rename', [{ name: 'old' }], async handle => {
      await expect(
        handle.executeUpdate('rename', { args: ['new'] }),
      ).resolves.toEqual({ from: 'old', to: 'new' });
      await expect(
        handle.executeUpdate('rename', { args: [' '] }),
      ).rejects.toMatchObject({
        cause: { message: 'The name must not be empty' },
      });
      await handle.signal('finish');
      await expect(handle.result()).resolves.toBe('new');
    });
  });
});
