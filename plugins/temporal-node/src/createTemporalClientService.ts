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
import {
  describeAllNamespaces,
  describeNamespace,
  toNamespaceError,
} from './namespaces';
import {
  TemporalClientService,
  TemporalNamespace,
  TemporalNamespaceList,
} from './types';

/** How long describing namespaces waits for a cluster to connect. */
const CONNECT_WAIT_MS = 3_000;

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

  const getConfig = () => {
    config ??= readTemporalConfig(options.config);
    return config;
  };
  const connectionFor = (namespace: string) =>
    findConnection(getConfig(), namespace);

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

  async function connect(
    target: TemporalConnectionConfig,
  ): Promise<Connection> {
    if (stopped) {
      throw new ServiceUnavailableError('The backend is shutting down');
    }
    let connection = connections.get(target.name);
    if (!connection) {
      connection = open(target);
      connections.set(target.name, connection);
    }
    return connection;
  }

  /**
   * Like `connect`, but gives up sooner, so that a cluster that is down doesn't
   * hold up what is known about the others. A slow one can still connect, for
   * the next call.
   */
  async function connectSoon(
    target: TemporalConnectionConfig,
  ): Promise<Connection> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`No connection after ${CONNECT_WAIT_MS} ms`)),
        CONNECT_WAIT_MS,
      );
    });
    try {
      return await Promise.race([connect(target), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  function uiUrl(namespace: string, ...path: string[]): string | undefined {
    const { uiBaseUrl } = connectionFor(namespace);
    return (
      uiBaseUrl &&
      `${uiBaseUrl}/${['namespaces', namespace, ...path]
        .map(encodeURIComponent)
        .join('/')}`
    );
  }

  /** Reads one namespace, or uses what is already known about it. */
  async function toNamespace(
    target: TemporalConnectionConfig,
    name: string,
    known?: Partial<TemporalNamespace>,
  ): Promise<TemporalNamespace> {
    const url = uiUrl(name, 'workflows');
    const base = {
      name,
      connection: target.name,
      ...(url ? { uiUrl: url } : {}),
    };
    try {
      const details =
        known ?? (await describeNamespace(await connectSoon(target), name));
      return { ...base, ...details };
    } catch (e) {
      logger.warn(
        `Could not read Temporal namespace '${name}' on '${target.name}'`,
        toError(e),
      );
      return { ...base, error: toNamespaceError(e) };
    }
  }

  async function namespacesOf(
    target: TemporalConnectionConfig,
  ): Promise<TemporalNamespaceList> {
    const { name } = target;
    if (target.namespaces) {
      const names = [...new Set(target.namespaces)];
      const namespaces = await Promise.all(
        names.map(namespace => toNamespace(target, namespace)),
      );
      // One that is missing says nothing about the rest of the cluster.
      const down = namespaces.every(n => n.error === 'unavailable');
      return {
        connections: [{ name, ...(down ? { error: 'unavailable' } : {}) }],
        namespaces,
      };
    }
    try {
      const all = await describeAllNamespaces(await connectSoon(target));
      const own = [...all].filter(
        ([namespace]) => connectionFor(namespace) === target,
      );
      return {
        connections: [{ name }],
        namespaces: await Promise.all(
          own.map(([namespace, known]) =>
            toNamespace(target, namespace, known),
          ),
        ),
      };
    } catch (e) {
      logger.warn(
        `Could not list the namespaces of Temporal '${name}'`,
        toError(e),
      );
      return {
        connections: [{ name, error: 'unavailable' }],
        namespaces: [],
      };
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
      const connection = await connect(connectionFor(namespace));
      return new Client({ connection, namespace });
    },
    getUiUrl(namespace, workflowId, runId) {
      const run = runId ? [runId, 'history'] : [];
      return uiUrl(namespace, 'workflows', workflowId, ...run);
    },
    getScheduleUiUrl(namespace, scheduleId) {
      return uiUrl(namespace, 'schedules', scheduleId);
    },
    async listNamespaces() {
      const lists = await Promise.all(
        getConfig().connections.map(namespacesOf),
      );
      return {
        connections: lists.flatMap(list => list.connections),
        namespaces: lists.flatMap(list => list.namespaces),
      };
    },
    async getNamespace(namespace) {
      return toNamespace(connectionFor(namespace), namespace);
    },
  };
}
