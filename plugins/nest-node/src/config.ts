import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { ThermostatCapabilities } from '@beverts312/backstage-plugin-smart-home-common';

export interface NestConfig {
  projectId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  events?: { subscription: string; keyFile?: string };
  limits: ThermostatCapabilities['limits'];
  /** The base URL of a fake Google, without a trailing slash. */
  apiUrl?: string;
}

const ACCOUNT_KEYS = [
  'projectId',
  'clientId',
  'clientSecret',
  'refreshToken',
] as const;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

const invalid = (key: string, reason: string) =>
  new InputError(`Invalid config at nest.${key}: ${reason}`);

function readUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid('apiUrl', 'it is not a URL');
  }
  if (url.protocol === 'http:' && !LOOPBACK.includes(url.hostname)) {
    throw invalid('apiUrl', 'http is only allowed for this machine');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw invalid(
      'apiUrl',
      'it must be an https URL without credentials or a query',
    );
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function readLimits(config: Config): ThermostatCapabilities['limits'] {
  const minCelsius = config.getOptionalNumber('nest.limits.minCelsius') ?? 10;
  const maxCelsius = config.getOptionalNumber('nest.limits.maxCelsius') ?? 30;
  if (!(minCelsius < maxCelsius)) {
    throw invalid('limits', 'minCelsius must be lower than maxCelsius');
  }
  return { minCelsius, maxCelsius };
}

function readEvents(config: Config): NestConfig['events'] {
  if (!config.has('nest.events')) {
    return undefined;
  }
  const subscription = config.getString('nest.events.subscription').trim();
  if (!/^projects\/[^/\s]+\/subscriptions\/[^/\s]+$/.test(subscription)) {
    throw invalid(
      'events.subscription',
      'it must look like projects/<project>/subscriptions/<name>',
    );
  }
  const keyFile = config.getOptionalString('nest.events.keyFile');
  return { subscription, ...(keyFile && { keyFile }) };
}

/** Reads and checks `nest`; a bad config stops the backend. */
export function readNestConfig(config: Config): NestConfig | undefined {
  const limits = readLimits(config);
  const events = readEvents(config);
  const apiUrl = config.getOptionalString('nest.apiUrl');
  const account = ACCOUNT_KEYS.map(
    key => [key, config.getOptionalString(`nest.${key}`)?.trim()] as const,
  );
  const missing = account.filter(([, value]) => !value).map(([key]) => key);
  if (missing.length === ACCOUNT_KEYS.length) {
    return undefined;
  }
  if (missing.length) {
    throw new InputError(
      `Invalid config at nest: ${missing.join(', ')} must be set too`,
    );
  }
  const { projectId, ...rest } = Object.fromEntries(account) as Record<
    (typeof ACCOUNT_KEYS)[number],
    string
  >;
  if (!/^[\w-]+$/.test(projectId)) {
    throw invalid(
      'projectId',
      'it must be the ID from the Device Access Console',
    );
  }
  return {
    projectId,
    ...rest,
    limits,
    ...(events && { events }),
    ...(apiUrl && { apiUrl: readUrl(apiUrl) }),
  };
}
