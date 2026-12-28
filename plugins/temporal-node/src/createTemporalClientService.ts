import {
  LoggerService,
  RootLifecycleService,
} from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { ServiceUnavailableError, toError } from '@backstage/errors';
import { Client, Connection, ConnectionOptions } from '@temporalio/client';
import {
  TemporalConfig,
  TemporalConnectionConfig,
  findConnection,
  readTemporalConfig,
} from './config';
import { TemporalClientService } from './types';

function connectionOptions({
  address,
  tls,
}: TemporalConnectionConfig): ConnectionOptions {
  if (!tls) {
    return { address };
  }
  const { ca, clientCert, serverName } = tls;
  return {
    address,
    tls: {
      ...(ca ? { serverRootCACertificate: Buffer.from(ca) } : {}),
      ...(clientCert
        ? {
            clientCertPair: {
              crt: Buffer.from(clientCert.cert),
              key: Buffer.from(clientCert.key),
            },
          }
        : {}),
      ...(serverName ? { serverNameOverride: serverName } : {}),
    },
  };
}

/**
 * Creates the service for the clusters in `temporal.connections`. The config
 * is read and connections are made on first use, so neither a mistake in the
 * config nor a cluster that is down stops the backend from starting.
 *
 * @public
 */
export function createTemporalClientService(options: {
  config: Config;
  logger: LoggerService;
  lifecycle: RootLifecycleService;
}): TemporalClientService {
  const { logger, lifecycle } = options;
  const connections = new Map<string, Promise<Connection>>();
  let config: TemporalConfig | undefined;
  let stopped = false;

  const connectionFor = (namespace: string) => {
    config ??= readTemporalConfig(options.config);
    return findConnection(config, namespace);
  };

  async function open(target: TemporalConnectionConfig): Promise<Connection> {
    const { name, address } = target;
    try {
      const connection = await Connection.connect(connectionOptions(target));
      logger.info(`Connected to Temporal '${name}' at ${address}`);
      return connection;
    } catch (e) {
      // Let the next call try again.
      connections.delete(name);
      throw new ServiceUnavailableError(
        `Could not connect to Temporal '${name}' at ${address}: ${
          toError(e).message
        }`,
      );
    }
  }

  lifecycle.addShutdownHook(async () => {
    stopped = true;
    // One that is still connecting is closed once it is open.
    await Promise.allSettled(
      [...connections.values()].map(async connection =>
        (await connection).close(),
      ),
    );
  });

  return {
    async getClient(namespace) {
      const target = connectionFor(namespace);
      if (stopped) {
        throw new ServiceUnavailableError('The backend is shutting down');
      }
      let connection = connections.get(target.name);
      if (!connection) {
        connection = open(target);
        connections.set(target.name, connection);
      }
      return new Client({ connection: await connection, namespace });
    },
    getUiUrl(namespace, workflowId, runId) {
      const { uiBaseUrl } = connectionFor(namespace);
      if (!uiBaseUrl) {
        return undefined;
      }
      const path = ['namespaces', namespace, 'workflows', workflowId];
      if (runId) {
        path.push(runId, 'history');
      }
      return `${uiBaseUrl}/${path.map(encodeURIComponent).join('/')}`;
    },
  };
}
