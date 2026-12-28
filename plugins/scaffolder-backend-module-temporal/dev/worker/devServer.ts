import { TestWorkflowEnvironment } from '@temporalio/testing';

/**
 * Starts a Temporal server with its UI, that forgets everything when it stops.
 * Downloads the Temporal CLI for it the first time, unless
 * `TEMPORAL_CLI_PATH` has one.
 */
export async function startDevServer(address: string, namespace: string) {
  const { hostname, port } = new URL(`http://${address}`);
  if (!['localhost', '127.0.0.1'].includes(hostname)) {
    throw new Error(`Can only start a server on localhost, not ${hostname}`);
  }
  const uiPort = Number(port) + 1000;
  const path = process.env.TEMPORAL_CLI_PATH;
  const server = await TestWorkflowEnvironment.createLocal({
    server: {
      ip: '127.0.0.1',
      port: Number(port),
      uiPort,
      namespace,
      startupTimeout: '30 seconds',
      log: { format: 'pretty', level: 'error' },
      ...(path && { executable: { type: 'existing-path', path } }),
    },
  });
  // eslint-disable-next-line no-console
  console.log(
    `Temporal is at ${address}, and its UI at http://localhost:${uiPort}`,
  );
  return server;
}
