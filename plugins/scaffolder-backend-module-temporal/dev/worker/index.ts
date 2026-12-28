import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';

export const TASK_QUEUE = 'backstage-samples';

/** Runs the sample workflows until the process is stopped. */
export async function runWorker(workflowsPath: string) {
  const connection = await NativeConnection.connect({
    address: process.env.TEMPORAL_ADDRESS || 'localhost:7233',
  });
  try {
    const worker = await Worker.create({
      connection,
      namespace: process.env.TEMPORAL_NAMESPACE || 'default',
      taskQueue: TASK_QUEUE,
      workflowsPath,
      activities,
      // Or the SDK holds heartbeats, and so cancellation, back for longer.
      maxHeartbeatThrottleInterval: '2 seconds',
    });
    await worker.run();
  } finally {
    await connection.close();
  }
}
