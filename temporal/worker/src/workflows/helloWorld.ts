import { proxyActivities } from '@temporalio/workflow';
import type { Activities } from '../activities';

export interface HelloWorldInput {
  /** Defaults to `world`. */
  name?: string;
}

const { sayHello } = proxyActivities<Activities>({
  startToCloseTimeout: '1 minute',
  retry: { maximumAttempts: 3 },
});

/** Say hello, to check that Temporal and the worker work. Changes nothing. */
export async function helloWorldWorkflow(
  input: HelloWorldInput = {},
): Promise<string> {
  return sayHello({ name: input.name ?? 'world' });
}
