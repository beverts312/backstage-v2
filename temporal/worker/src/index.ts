import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { CatalogClient } from '@backstage/catalog-client';
import { createAwsProvider } from '@beverts312/backstage-plugin-cloud-resources-import-aws';
import { createCloudflareProvider } from '@beverts312/backstage-plugin-cloud-resources-import-cloudflare';
import { createGoogleProvider } from '@beverts312/backstage-plugin-cloud-resources-import-google';
import { Octokit } from '@octokit/core';
import { NativeConnection, Worker } from '@temporalio/worker';
import { createActivities } from './activities';
import { HEARTBEAT_INTERVAL_MS } from './activities/context';
import { prepareWorkDir } from './activities/checkout';
import { readConfig } from './config';
import { TASK_QUEUE } from './types';

async function main() {
  const config = readConfig(process.env);
  await prepareWorkDir(config.workDir);

  const ownTaskQueue = `${TASK_QUEUE}-${hostname()}-${randomUUID()}`;
  const { backstage } = config;
  const octokit = new Octokit({ auth: config.githubToken });
  const activities = createActivities({
    ...config,
    ownTaskQueue,
    github: { request: (route, params) => octokit.request(route, params) },
    catalog: backstage && {
      client: new CatalogClient({
        discoveryApi: {
          getBaseUrl: async pluginId => `${backstage.url}/api/${pluginId}`,
        },
      }),
      token: backstage.token,
    },
    // One provider per cloud vendor.
    providers: [
      createAwsProvider(),
      createCloudflareProvider(),
      createGoogleProvider(),
    ],
  });

  const connection = await NativeConnection.connect({
    address: config.temporalAddress,
  });
  try {
    const options = {
      connection,
      namespace: config.temporalNamespace,
      activities,
      maxConcurrentActivityTaskExecutions: config.jobs,
      shutdownGraceTime: '20s',
      // Or the SDK holds heartbeats back for most of their timeout.
      maxHeartbeatThrottleInterval: HEARTBEAT_INTERVAL_MS,
    } as const;
    const workers = await Promise.all([
      Worker.create({
        ...options,
        taskQueue: TASK_QUEUE,
        // Made by `yarn bundle`, which also puts this file in dist/.
        // eslint-disable-next-line no-restricted-syntax
        workflowBundle: { codePath: join(__dirname, 'workflow-bundle.js') },
      }),
      Worker.create({ ...options, taskQueue: ownTaskQueue }),
    ]);
    // Temporal's runtime shuts both down on SIGTERM and SIGINT.
    await Promise.all(workers.map(worker => worker.run()));
  } finally {
    await connection.close();
  }
}

main().catch(error => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
