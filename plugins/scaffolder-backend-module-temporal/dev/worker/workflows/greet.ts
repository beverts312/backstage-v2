import { proxyActivities } from '@temporalio/workflow';
import type * as activities from '../activities';

const { composeGreeting } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 seconds',
});

/** Finishes right away. */
export async function greet(input: { name?: string } = {}): Promise<string> {
  return composeGreeting(input.name ?? 'world');
}
