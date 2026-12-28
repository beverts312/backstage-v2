import { Client } from '@temporalio/client';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { startDevServer } from './devServer';
import { createSampleSchedule } from './sampleSchedule';

export const TASK_QUEUE = 'backstage-samples';

/** Runs the sample workflows until the process is stopped. */
export async function runWorker(
  workflowsPath: string,
  options: { withServer: boolean },
) {
  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const namespace = process.env.TEMPORAL_NAMESPACE || 'default';
  const server = options.withServer
    ? await startDevServer(address, namespace)
    : undefined;
  try {
    const connection = await NativeConnection.connect({ address });
    try {
      const worker = await Worker.create({
        connection,
        namespace,
        taskQueue: TASK_QUEUE,
        workflowsPath,
        activities,
        // Or the SDK holds heartbeats, and so cancellation, back for longer.
        maxHeartbeatThrottleInterval: '2 seconds',
      });
      await createSampleSchedule(
        new Client({ connection, namespace }),
        TASK_QUEUE,
      );
      await worker.run();
    } finally {
      await connection.close();
    }
  } finally {
    await server?.teardown();
  }
}
