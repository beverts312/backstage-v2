import { X509Certificate } from 'crypto';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/** One entry of `hue.bridges`. */
export interface HueBridgeConfig {
  name: string;
  /** The base URL, without a trailing slash. */
  url: string;
  /** Lower case. */
  bridgeId: string;
  /** PEM. Always set for an https URL. */
  certificate?: string;
  applicationKey: string;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const BRIDGE_ID = /^[0-9a-f]{16}$/;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

function readUrl(host: string, path: string): string {
  const hasScheme = /^[a-z]+:\/\//i.test(host);
  let url: URL;
  try {
    url = new URL(hasScheme ? host : `https://${host}`);
  } catch {
    throw new InputError(`Invalid config at ${path}: '${host}' is not a host`);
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

function readCertificate(config: Config, path: string): string {
  const certificate = config.getOptionalString('certificate');
  if (!certificate) {
    throw new InputError(
      `Missing config at ${path}: the bridge's certificate is needed to connect safely; see the README of @beverts312/backstage-plugin-hue-node`,
    );
  }
  try {
    return new X509Certificate(certificate).toString();
  } catch {
    throw new InputError(`Invalid config at ${path}: not a PEM certificate`);
  }
}

/** Reads and checks `hue.bridges`; a bad config stops the backend. */
export function readHueConfig(config: Config): HueBridgeConfig[] {
  const bridges = (config.getOptionalConfigArray('hue.bridges') ?? []).map(
    (bridge, index) => {
      const path = `hue.bridges[${index}]`;
      const name = bridge.getString('name');
      if (!NAME.test(name) || name.length > 40) {
        throw new InputError(
          `Invalid config at ${path}.name: '${name}' must be at most 40 lower-case letters, digits and single dashes`,
        );
      }
      const bridgeId = bridge.getString('bridgeId').toLowerCase();
      if (!BRIDGE_ID.test(bridgeId)) {
        throw new InputError(
          `Invalid config at ${path}.bridgeId: '${bridgeId}' must be 16 hexadecimal characters`,
        );
      }
      const url = readUrl(bridge.getString('host'), `${path}.host`);
      return {
        name,
        url,
        bridgeId,
        ...(url.startsWith('https:')
          ? { certificate: readCertificate(bridge, `${path}.certificate`) }
          : {}),
        applicationKey: bridge.getString('applicationKey'),
      };
    },
  );
  const names = bridges.map(bridge => bridge.name);
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate) {
    throw new InputError(
      `Invalid config at hue.bridges: bridge '${duplicate}' is listed twice`,
    );
  }
  return bridges;
}
