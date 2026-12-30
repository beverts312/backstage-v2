import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

export interface RingConfig {
  clientId: string;
  clientSecret: string;
  hmacKey: string;
  tokenKey: string;
  /** The base URL of a fake Ring, without a trailing slash. */
  apiUrl?: string;
}

const APP_KEYS = ['clientId', 'clientSecret', 'hmacKey', 'tokenKey'] as const;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const MIN_KEY_LENGTH = 32;

const invalid = (key: string, reason: string) =>
  new InputError(`Invalid config at ring.${key}: ${reason}`);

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

/** Reads and checks `ring`; a bad config stops the backend. */
export function readRingConfig(config: Config): RingConfig | undefined {
  const apiUrl = config.getOptionalString('ring.apiUrl');
  const app = APP_KEYS.map(
    key => [key, config.getOptionalString(`ring.${key}`)?.trim()] as const,
  );
  const missing = app.filter(([, value]) => !value).map(([key]) => key);
  if (missing.length === APP_KEYS.length) {
    return undefined;
  }
  if (missing.length) {
    throw new InputError(
      `Invalid config at ring: ${missing.join(', ')} must be set too`,
    );
  }
  const values = Object.fromEntries(app) as Record<
    (typeof APP_KEYS)[number],
    string
  >;
  if (values.tokenKey.length < MIN_KEY_LENGTH) {
    throw invalid(
      'tokenKey',
      `it must have at least ${MIN_KEY_LENGTH} characters`,
    );
  }
  return { ...values, ...(apiUrl && { apiUrl: readUrl(apiUrl) }) };
}
