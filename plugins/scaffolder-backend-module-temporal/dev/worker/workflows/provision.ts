import {
  ActivityCancellationType,
  defineQuery,
  proxyActivities,
  setHandler,
} from '@temporalio/workflow';
import type * as activities from '../activities';

export interface ProvisionInput {
  name: string;
  /** How long each of the three steps takes. Default: 20. */
  secondsPerStep?: number;
}

export interface ProvisionProgress {
  completed: number;
  total: number;
  /** Not set when everything is done. */
  current?: string;
}

const STEPS = ['network', 'database', 'service'];

const { provisionStep } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 minutes',
  heartbeatTimeout: '10 seconds',
  cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
});

/** Takes a minute, and reports how far it is through the `progress` query. */
export async function provision(
  input: ProvisionInput,
): Promise<{ name: string; created: string[] }> {
  const created: string[] = [];
  setHandler(
    defineQuery<ProvisionProgress>('progress'),
    (): ProvisionProgress => ({
      completed: created.length,
      total: STEPS.length,
      current: STEPS[created.length],
    }),
  );
  for (const step of STEPS) {
    await provisionStep({ step, seconds: input.secondsPerStep ?? 20 });
    created.push(step);
  }
  return { name: input.name, created };
}
