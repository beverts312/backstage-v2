import { X509Certificate } from 'crypto';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** How to connect to a console: one entry of `ubiquiti.consoles`. @public */
export interface UbiquitiConsoleConfig {
  name: string;
  /** The base URL, without a trailing slash. */
  url: string;
  /** PEM. */
  certificate?: string;
  apiKey: string;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

function readUrl(host: string, path: string): string {
  const hasScheme = /^[a-z]+:\/\//i.test(host);
  let url: URL;
  try {
    url = new URL(hasScheme ? host : `https://${host}`);
  } catch {
    throw new InputError(`Invalid config at ${path}: not a host`);
  }
  if (url.protocol === 'http:' && !LOOPBACK.includes(url.hostname)) {
    throw new InputError(
      `Invalid config at ${path}: http is only allowed for this machine`,
    );
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new InputError(`Invalid config at ${path}: must be only a host`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function readCertificate(certificate: string, path: string): string {
  try {
    return new X509Certificate(certificate).toString();
  } catch {
    throw new InputError(`Invalid config at ${path}: not a PEM certificate`);
  }
}

function readApiKey(value: string, path: string): string {
  const apiKey = value.trim();
  if (!/^[\x21-\x7e]+$/.test(apiKey)) {
    throw new InputError(`Invalid config at ${path}: not an API key`);
  }
  return apiKey;
}

/**
 * Reads and checks one console in config, for a plugin with consoles of its own. It
 * has the same settings as one in `ubiquiti.consoles`.
 *
 * @param path - Where it is in config, for the errors.
 * @public
 */
export function readUbiquitiConsoleEntry(
  entry: Config,
  path: string,
): UbiquitiConsoleConfig {
  const name = entry.getString('name');
  if (!NAME.test(name) || name.length > 20) {
    throw new InputError(
      `Invalid config at ${path}.name: '${name}' must be at most 20 lower-case letters, digits and single dashes`,
    );
  }
  const certificate = entry.getOptionalString('certificate');
  return {
    name,
    url: readUrl(entry.getString('host'), `${path}.host`),
    ...(certificate && {
      certificate: readCertificate(certificate, `${path}.certificate`),
    }),
    apiKey: readApiKey(entry.getString('apiKey'), `${path}.apiKey`),
  };
}

/** Reads and checks `ubiquiti.consoles`; a bad config stops the backend. */
export function readUbiquitiConfig(config: Config): UbiquitiConsoleConfig[] {
  const consoles = (
    config.getOptionalConfigArray('ubiquiti.consoles') ?? []
  ).map((entry, index) =>
    readUbiquitiConsoleEntry(entry, `ubiquiti.consoles[${index}]`),
  );
  const names = consoles.map(({ name }) => name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) {
    throw new InputError(
      `Invalid config at ubiquiti.consoles: console '${duplicate}' is listed twice`,
    );
  }
  return consoles;
}

/**
 * Gets how to connect to the console with this name in `ubiquiti.consoles`, or
 * `undefined` if there is none. For a `UbiquitiConsoleConnection`.
 *
 * @public
 */
export function readUbiquitiConsoleConfig(
  config: Config,
  name: string,
  options: {
    /** Used instead of the console's own, for another UniFi application. */
    apiKey?: {
      value: string;
      /** Where it is in config, for the error if it isn't an API key. */
      path: string;
    };
  } = {},
): UbiquitiConsoleConfig | undefined {
  const found = readUbiquitiConfig(config).find(entry => entry.name === name);
  const { apiKey } = options;
  return found && apiKey
    ? { ...found, apiKey: readApiKey(apiKey.value, apiKey.path) }
    : found;
}
