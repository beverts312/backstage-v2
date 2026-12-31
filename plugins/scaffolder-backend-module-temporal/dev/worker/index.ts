import { Client } from '@temporalio/client';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { startDevServer } from './devServer';
import { createSampleSchedule } from './sampleSchedule';

export const TASK_QUEUE = 'backstage-samples';

/** Runs the sample workflows until the process is stopped. */
export async function runWorker(
  workflowsPath: string,
  options: { withServer: boolean; fakeSherlockPath: string },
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
      const workers = [worker];
      // Never on another server, where it would answer searches that are for the
      // real one.
      if (server) {
        workers.push(
          await Worker.create({
            connection,
            namespace,
            taskQueue: 'sherlock',
            workflowsPath: options.fakeSherlockPath,
          }),
        );
      }
      await Promise.all(workers.map(w => w.run()));
    } finally {
      await connection.close();
    }
  } finally {
    await server?.teardown();
  }
}
