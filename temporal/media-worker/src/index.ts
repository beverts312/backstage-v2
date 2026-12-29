import { join } from 'node:path';
import { ConfigSources, FileConfigSource } from '@backstage/config-loader';
import { createGcsService } from '@beverts312/backstage-plugin-gcs-node';
import { createMediaStoresService } from '@beverts312/backstage-plugin-media-node';
import { createS3Service } from '@beverts312/backstage-plugin-s3-node';
import { createStorageService } from '@beverts312/backstage-plugin-storage-node';
import { NativeConnection, Worker } from '@temporalio/worker';
import {
  createActivities,
  HEARTBEAT_INTERVAL_MS,
  prepareWorkDir,
} from './activities';
import { readConfig } from './config';

async function main() {
  const { workDir, timeoutMs, maxOutputBytes, ...settings } = readConfig(
    process.env,
  );
  const config = await ConfigSources.toConfig(
    FileConfigSource.create({ path: settings.configFile, watch: false }),
  );
  const stores = createMediaStoresService({
    config,
    s3: createS3Service({ config }),
    gcs: createGcsService({ config }),
  });
  const storage = config.has('storage')
    ? createStorageService({ config })
    : undefined;
  if (!(await stores.listStores()).length && !storage) {
    throw new Error(
      `There is nothing in media.stores or storage in ${settings.configFile}`,
    );
  }
  await prepareWorkDir(workDir);

  const connection = await NativeConnection.connect({
    address: settings.temporalAddress,
  });
  try {
    const worker = await Worker.create({
      connection,
      namespace: settings.temporalNamespace,
      taskQueue: settings.taskQueue,
      activities: createActivities({
        stores,
        storage,
        workDir,
        timeoutMs,
        maxOutputBytes,
      }),
      maxConcurrentActivityTaskExecutions: settings.jobs,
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
    config.close?.();
  }
}

main().catch(error => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
