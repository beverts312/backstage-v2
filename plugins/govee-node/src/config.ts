import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

export interface GoveeConfig {
  apiKey: string;
  /** The base URL, without a trailing slash. */
  apiUrl: string;
}

const DEFAULT_API_URL = 'https://openapi.api.govee.com';
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

function readUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InputError('Invalid config at govee.apiUrl: it is not a URL');
  }
  if (url.protocol === 'http:' && !LOOPBACK.includes(url.hostname)) {
    throw new InputError(
      'Invalid config at govee.apiUrl: http is only allowed for this machine',
    );
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new InputError(
      'Invalid config at govee.apiUrl: it must be an https URL without credentials or a query',
    );
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

/** Reads and checks `govee`; a bad config stops the backend. */
export function readGoveeConfig(config: Config): GoveeConfig | undefined {
  const apiUrl = readUrl(
    config.getOptionalString('govee.apiUrl') ?? DEFAULT_API_URL,
  );
  const apiKey = config.getOptionalString('govee.apiKey')?.trim();
  if (apiKey === undefined) {
    return undefined;
  }
  // Anything else can't be sent in a header, and the error would quote it.
  if (!/^[\x21-\x7e]+$/.test(apiKey)) {
    throw new InputError(
      'Invalid config at govee.apiKey: it has characters that no API key has',
    );
  }
  return { apiKey, apiUrl };
}
