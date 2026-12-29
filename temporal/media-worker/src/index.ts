import { join } from 'node:path';
import { NativeConnection, Worker } from '@temporalio/worker';
import {
  createActivities,
  HEARTBEAT_INTERVAL_MS,
  prepareWorkDir,
} from './activities';
import { readConfig } from './config';

async function main() {
  const config = readConfig(process.env);
  await prepareWorkDir(config.workDir);

  const connection = await NativeConnection.connect({
    address: config.temporalAddress,
  });
  try {
    const worker = await Worker.create({
      connection,
      namespace: config.temporalNamespace,
      taskQueue: config.taskQueue,
      activities: createActivities(config),
      maxConcurrentActivityTaskExecutions: config.jobs,
      shutdownGraceTime: '5s',
      // Or the SDK holds heartbeats back for most of their timeout.
      maxHeartbeatThrottleInterval: HEARTBEAT_INTERVAL_MS,
      // Made by `yarn bundle`, which also puts this file in dist/.
      // eslint-disable-next-line no-restricted-syntax
      workflowBundle: { codePath: join(__dirname, 'workflow-bundle.js') },
    });
    // Temporal's runtime shuts it down on SIGTERM and SIGINT.
    await worker.run();
  } finally {
    await connection.close();
  }
}

main().catch(error => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
