import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import type { TemplateAction } from '@backstage/plugin-scaffolder-node';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import type { ActionDeps } from '../../src/startWorkflow';
import * as activities from './activities';
import { bundleWorkflows } from './bundleWorkflows';

/** For tests: runs actions against a real server and the sample workflows. */
export function useActions() {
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

  /** A task with one step. Each `run` is an attempt at it. */
  function setup(
    createAction: (deps: ActionDeps) => TemplateAction<any, any, any>,
    input: Record<string, unknown>,
    { allow = [{ namespace: 'default' }] }: { allow?: object[] } = {},
  ) {
    tasks += 1;
    const action = createAction({
      config: new ConfigReader({ temporal: { scaffolder: { allow } } }),
      temporal: {
        getClient: async () => env.client,
        getUiUrl: (_: string, id: string) => `http://ui/${id}`,
      } as any,
    });
    const logger = mockServices.logger.mock();
    const output: Record<string, any> = {};
    const abort = new AbortController();
    const checkpoints = new Map<string, unknown>();
    const run = () => {
      // As in the scaffolder, an attempt only sees those of earlier ones.
      const earlier = new Map(checkpoints);
      return action.handler({
        input,
        task: { id: `task-${tasks}` },
        step: { id: 'step' },
        signal: abort.signal,
        logger,
        output: (name: string, value: unknown) => {
          output[name] = value;
        },
        checkpoint: async ({ key, fn }: any) => {
          const value = earlier.has(key) ? earlier.get(key) : await fn();
          checkpoints.set(key, value);
          return value;
        },
      } as any) as Promise<void>;
    };
    const status = async (workflowId: string = output.workflowId) =>
      (await env.client.workflow.getHandle(workflowId).describe()).status.name;
    return { run, output, logger, abort, status };
  }

  return { taskQueue, client: () => env.client, setup };
}
