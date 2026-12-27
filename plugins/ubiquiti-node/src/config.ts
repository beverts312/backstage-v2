import { X509Certificate } from 'crypto';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** One entry of `ubiquiti.consoles`. */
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

/** Reads and checks `ubiquiti.consoles`; a bad config stops the backend. */
export function readUbiquitiConfig(config: Config): UbiquitiConsoleConfig[] {
  const consoles = (
    config.getOptionalConfigArray('ubiquiti.consoles') ?? []
  ).map((entry, index) => {
    const path = `ubiquiti.consoles[${index}]`;
    const name = entry.getString('name');
    if (!NAME.test(name) || name.length > 20) {
      throw new InputError(
        `Invalid config at ${path}.name: '${name}' must be at most 20 lower-case letters, digits and single dashes`,
      );
    }
    const certificate = entry.getOptionalString('certificate');
    const apiKey = entry.getString('apiKey').trim();
    if (!/^[\x21-\x7e]+$/.test(apiKey)) {
      throw new InputError(`Invalid config at ${path}.apiKey: not an API key`);
    }
    return {
      name,
      url: readUrl(entry.getString('host'), `${path}.host`),
      ...(certificate && {
        certificate: readCertificate(certificate, `${path}.certificate`),
      }),
      apiKey,
    };
  });
  const names = consoles.map(({ name }) => name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) {
    throw new InputError(
      `Invalid config at ubiquiti.consoles: console '${duplicate}' is listed twice`,
    );
  }
  return consoles;
}
