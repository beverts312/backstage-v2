import { createWorkflowQueryAction } from '../../src/actions/workflowQuery';
import { createWorkflowUpdateAction } from '../../src/actions/workflowUpdate';
import { useActions } from './useActions';

jest.setTimeout(60_000);

const server = useActions();
let ids = 0;

async function start(type: string, input: object) {
  ids += 1;
  return server.client().workflow.start(type, {
    taskQueue: server.taskQueue,
    workflowId: `${type}-${ids}`,
    args: [input],
  });
}

const ALLOWS_GREET = {
  allow: [{ namespace: 'default', workflowType: 'greet' }],
};

describe('temporal:workflow:query', () => {
  const query = (input: object, options?: object) =>
    server.setup(
      createWorkflowQueryAction,
      { namespace: 'default', queryName: 'progress', ...input },
      options,
    );

  it('outputs the result, also after the workflow has ended', async () => {
    const handle = await start('provision', { name: 'a', secondsPerStep: 1 });
    const { workflowId } = handle;
    const { run, output } = query({ workflowId });
    await run();
    expect(output.result).toMatchObject({ total: 3 });
    await handle.result();
    await run();
    expect(output).toEqual({ result: { completed: 3, total: 3 } });
  });

  it('says why there is no result', async () => {
    const handle = await start('provision', { name: 'a', secondsPerStep: 600 });
    const { workflowId } = handle;
    await expect(
      query({ workflowId, queryName: 'nope' }).run(),
    ).rejects.toThrow(
      /^Workflow '.*' did not answer the query 'nope': .*Registered queries: .*progress/,
    );
    await expect(query({ workflowId: 'missing' }).run()).rejects.toThrow(
      "There is no workflow 'missing' in namespace 'default'",
    );
    const refused = query({ workflowId }, ALLOWS_GREET);
    await expect(refused.run()).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(refused.output).toEqual({});
    await handle.terminate();
  });
});

describe('temporal:workflow:update', () => {
  const update = (input: object, options?: object) =>
    server.setup(
      createWorkflowUpdateAction,
      { namespace: 'default', updateName: 'rename', ...input },
      options,
    );

  // Not that a retry gets the same result: unlike a real server, this one runs
  // an update with the same ID again.
  it('outputs the result', async () => {
    const handle = await start('rename', { name: 'a' });
    const { run, output } = update({
      workflowId: handle.workflowId,
      args: ['b'],
    });
    await run();
    expect(output).toEqual({ result: { from: 'a', to: 'b' } });
    await handle.signal('finish');
    await expect(handle.result()).resolves.toBe('b');
  });

  it('fails with the reason of the validator', async () => {
    const handle = await start('rename', { name: 'a' });
    const { run } = update({ workflowId: handle.workflowId, args: [' '] });
    await expect(run()).rejects.toThrow(
      /^The update 'rename' of workflow '.*' failed: The name must not be empty$/,
    );
    await handle.signal('finish');
    await expect(handle.result()).resolves.toBe('a');
  });

  it('refuses a workflow that is not allowed, and changes nothing', async () => {
    const handle = await start('rename', { name: 'a' });
    const { run } = update(
      { workflowId: handle.workflowId, args: ['b'] },
      ALLOWS_GREET,
    );
    await expect(run()).rejects.toMatchObject({ name: 'NotAllowedError' });
    await handle.signal('finish');
    await expect(handle.result()).resolves.toBe('a');
  });

  it('says when the workflow has ended', async () => {
    const handle = await start('rename', { name: 'a' });
    await handle.terminate();
    const { run } = update({ workflowId: handle.workflowId, args: ['b'] });
    await expect(run()).rejects.toThrow(/can't be updated, as it has ended/);
  });
});
