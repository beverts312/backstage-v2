import { createWorkflowSignalAction } from '../../src/actions/workflowSignal';
import { createWorkflowSignalWithStartAction } from '../../src/actions/workflowSignalWithStart';
import { useActions } from './useActions';

jest.setTimeout(60_000);

const server = useActions();
const by = 'user:default/ada';
let ids = 0;

/** Start a workflow that waits for `approve`. */
async function startApproval() {
  ids += 1;
  const { taskQueue } = server;
  return server.client().workflow.start('awaitApproval', {
    taskQueue,
    workflowId: `approval-${ids}`,
  });
}

/** How many signals a workflow has got. */
async function signalsOf(workflowId: string, runId?: string) {
  const handle = server.client().workflow.getHandle(workflowId, runId);
  const { events } = await handle.fetchHistory();
  return (events ?? []).filter(e => e.workflowExecutionSignaledEventAttributes)
    .length;
}

const ALLOWS_GREET = {
  allow: [{ namespace: 'default', workflowType: 'greet' }],
};

describe('temporal:workflow:signal', () => {
  const signal = (input: object, options?: object) =>
    server.setup(
      createWorkflowSignalAction,
      { namespace: 'default', signalName: 'approve', args: [{ by }], ...input },
      options,
    );

  it('approves a workflow, and sends that once if it runs again', async () => {
    const handle = await startApproval();
    const { workflowId, firstExecutionRunId } = handle;
    const { run, output, logger } = signal({ workflowId });
    await run();
    expect(output).toEqual({
      workflowId,
      runId: firstExecutionRunId,
      url: `http://ui/${workflowId}`,
    });
    await expect(handle.result()).resolves.toEqual({ approved: true, by });

    // It has ended by now, which is no problem either.
    await run();
    await expect(signalsOf(workflowId)).resolves.toBe(1);
    expect(logger.info).toHaveBeenLastCalledWith(
      "An earlier attempt has sent the signal 'approve' already",
    );
  });

  it('signals again if the workflow was started again', async () => {
    const first = await startApproval();
    const { run, output } = signal({ workflowId: first.workflowId });
    await run();
    await first.result();
    const second = await server.client().workflow.start('awaitApproval', {
      taskQueue: server.taskQueue,
      workflowId: first.workflowId,
    });
    await run();
    expect(output.runId).toBe(second.firstExecutionRunId);
    await expect(second.result()).resolves.toMatchObject({ approved: true });
  });

  it('refuses a workflow that is not allowed, and sends nothing', async () => {
    const handle = await startApproval();
    const { run, output } = signal(
      { workflowId: handle.workflowId },
      ALLOWS_GREET,
    );
    await expect(run()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(output).toEqual({});
    await expect(signalsOf(handle.workflowId)).resolves.toBe(0);
    await handle.terminate();
  });

  it('says when the workflow has ended, or does not exist', async () => {
    const handle = await startApproval();
    await handle.terminate();
    await expect(
      signal({ workflowId: handle.workflowId }).run(),
    ).rejects.toThrow(
      /can't get the signal 'approve', as it has ended: it is terminated/,
    );
    await expect(signal({ workflowId: 'nope' }).run()).rejects.toThrow(
      "There is no workflow 'nope' in namespace 'default'",
    );
  });
});

describe('temporal:workflow:signalWithStart', () => {
  const signalWithStart = (input: object, options?: object) =>
    server.setup(
      createWorkflowSignalWithStartAction,
      {
        namespace: 'default',
        taskQueue: server.taskQueue,
        workflowType: 'awaitApproval',
        signalName: 'approve',
        signalArgs: [{ by }],
        ...input,
      },
      options,
    );

  it('starts a workflow with the signal, and does it once', async () => {
    const { run, output } = signalWithStart({});
    await run();
    const first = { ...output };
    expect(first.workflowId).toMatch(/^backstage-task-/);
    await expect(
      server.client().workflow.getHandle(first.workflowId).result(),
    ).resolves.toEqual({ approved: true, by });

    await run();
    expect(output).toEqual(first);
    await expect(signalsOf(first.workflowId)).resolves.toBe(1);
  });

  it('signals a workflow that is running', async () => {
    const handle = await startApproval();
    const { workflowId, firstExecutionRunId } = handle;
    const { run, output } = signalWithStart({ workflowId });
    await run();
    expect(output.runId).toBe(firstExecutionRunId);
    await expect(handle.result()).resolves.toEqual({ approved: true, by });
  });

  it('refuses to signal one that is not allowed or of another type', async () => {
    const handle = await startApproval();
    const { workflowId } = handle;
    const input = { workflowId, workflowType: 'greet' };
    await expect(
      signalWithStart(input, ALLOWS_GREET).run(),
    ).rejects.toMatchObject({ name: 'NotAllowedError' });
    await expect(signalWithStart(input).run()).rejects.toThrow(
      /is in use by a workflow of type 'awaitApproval', not 'greet'/,
    );
    await expect(signalsOf(workflowId)).resolves.toBe(0);
    await handle.terminate();
  });

  it('does not claim to signal one that another task completed', async () => {
    const handle = await startApproval();
    const { workflowId } = handle;
    await handle.signal('reject');
    await handle.result();
    await expect(signalWithStart({ workflowId }).run()).rejects.toThrow(
      /can't get the signal 'approve', as it has ended: it is completed/,
    );
    const again = signalWithStart({
      workflowId,
      idReusePolicy: 'ALLOW_DUPLICATE',
    });
    await again.run();
    await expect(
      server.client().workflow.getHandle(workflowId).result(),
    ).resolves.toMatchObject({ approved: true });
  });
});
