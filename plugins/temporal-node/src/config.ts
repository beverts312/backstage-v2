import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** The `tls` of a connection. All values are PEM text. @public */
export interface TemporalTlsConfig {
  ca?: string;
  clientCert?: { cert: string; key: string };
  serverName?: string;
}

/**
 * Temporal's own namespace. It is only used if a connection lists it, not
 * because the default connection gets every namespace.
 */
export const SYSTEM_NAMESPACE = 'temporal-system';

/** One entry of `temporal.connections`. @public */
export interface TemporalConnectionConfig {
  name: string;
  address: string;
  /** Every namespace, if undefined. */
  namespaces?: string[];
  /** Without a trailing slash. */
  uiBaseUrl?: string;
  /** A plaintext connection, if undefined. */
  tls?: TemporalTlsConfig;
}

/** The `temporal` config. @public */
export interface TemporalConfig {
  defaultConnection?: string;
  connections: TemporalConnectionConfig[];
}

function invalid(path: string, problem: string): InputError {
  return new InputError(`Invalid config at ${path}: ${problem}`);
}

function readUrl(value: string, path: string): string {
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    // Reported below.
  }
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw invalid(path, `'${value}' is not an http or https URL`);
  }
  return value.replace(/\/+$/, '');
}

function readTls(config: Config, path: string): TemporalTlsConfig {
  const ca = config.getOptionalString('ca');
  const cert = config.getOptionalString('cert');
  const key = config.getOptionalString('key');
  const serverName = config.getOptionalString('serverName');
  if (!cert !== !key) {
    throw invalid(path, `'cert' and 'key' must be set together`);
  }
  return {
    ...(ca ? { ca } : {}),
    ...(cert && key ? { clientCert: { cert, key } } : {}),
    ...(serverName ? { serverName } : {}),
  };
}

function readConnection(
  config: Config,
  index: number,
): TemporalConnectionConfig {
  const path = `temporal.connections[${index}]`;
  const namespaces = config.getOptionalStringArray('namespaces');
  if (namespaces?.length === 0) {
    throw invalid(`${path}.namespaces`, 'must list at least one namespace');
  }
  const uiBaseUrl = config.getOptionalString('uiBaseUrl');
  const tls = config.getOptionalConfig('tls');
  return {
    name: config.getString('name'),
    address: config.getString('address'),
    ...(namespaces ? { namespaces } : {}),
    ...(uiBaseUrl
      ? { uiBaseUrl: readUrl(uiBaseUrl, `${path}.uiBaseUrl`) }
      : {}),
    ...(tls ? { tls: readTls(tls, `${path}.tls`) } : {}),
  };
}

/** Reads and checks `temporal`. @public */
export function readTemporalConfig(config: Config): TemporalConfig {
  const temporal = config.getOptionalConfig('temporal');
  const connections = (
    temporal?.getOptionalConfigArray('connections') ?? []
  ).map(readConnection);

  const names = new Set<string>();
  const owners = new Map<string, string>();
  for (const { name, namespaces } of connections) {
    if (names.has(name)) {
      throw invalid('temporal.connections', `'${name}' is listed twice`);
    }
    names.add(name);
    for (const namespace of new Set(namespaces)) {
      const owner = owners.get(namespace);
      if (owner !== undefined) {
        throw invalid(
          'temporal.connections',
          `namespace '${namespace}' is on both '${owner}' and '${name}'`,
        );
      }
      owners.set(namespace, name);
    }
  }

  const defaultConnection =
    temporal?.getOptionalString('defaultConnection') ??
    (connections.length === 1 ? connections[0].name : undefined);
  if (defaultConnection !== undefined && !names.has(defaultConnection)) {
    throw invalid(
      'temporal.defaultConnection',
      `there is no connection named '${defaultConnection}'`,
    );
  }
  for (const { name, namespaces } of connections) {
    if (!namespaces && name !== defaultConnection) {
      throw invalid(
        'temporal.connections',
        `'${name}' needs 'namespaces', as it is not the default connection`,
      );
    }
  }
  return {
    ...(defaultConnection !== undefined ? { defaultConnection } : {}),
    connections,
  };
}

/**
 * The connection for a namespace: the one that lists it, or else the default
 * connection if that allows every namespace. Temporal's own has to be listed.
 */
export function findConnection(
  config: TemporalConfig,
  namespace: string,
): TemporalConnectionConfig {
  const connection =
    config.connections.find(c => c.namespaces?.includes(namespace)) ??
    config.connections.find(
      c =>
        c.name === config.defaultConnection &&
        !c.namespaces &&
        namespace !== SYSTEM_NAMESPACE,
    );
  if (!connection) {
    throw new InputError(
      `Temporal namespace '${namespace}' is not configured. Add it to the 'namespaces' of a connection in temporal.connections`,
    );
  }
  return connection;
}
