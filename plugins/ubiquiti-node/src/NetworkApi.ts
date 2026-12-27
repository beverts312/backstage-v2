import http from 'http';
import https from 'https';
import tls from 'tls';
import { X509Certificate } from 'crypto';
import { setTimeout as sleep } from 'timers/promises';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import { UbiquitiConsoleConfig } from './config';

/** What the UniFi Network API answers, as far as it is used here. */
export interface ApiSite {
  id: string;
  internalReference: string;
  name: string;
}
export interface ApiDevice {
  id: string;
  macAddress: string;
  name: string;
  model: string;
  ipAddress?: string;
  state: string;
  features: string[];
  /** Not in Network 9. */
  firmwareVersion?: string;
}
export interface ApiClient {
  id: string;
  name: string;
  type: string;
  macAddress?: string;
  ipAddress?: string;
  connectedAt?: string;
  uplinkDeviceId?: string;
}
interface ApiPage<T> {
  data: T[];
  totalCount: number;
}

const BASE_PATH = '/proxy/network/integration/v1';
const REQUEST_TIMEOUT_MS = 10_000;
/** The most the API allows. */
const PAGE_SIZE = 200;
const MAX_RETRIES = 3;
const MAX_WAIT_MS = 10_000;

/**
 * Reads the UniFi Network API of one console. A site that is gone is a
 * `NotFoundError`, and every other failure a `ServiceUnavailableError`. None
 * includes the API key.
 */
export class NetworkApi {
  private readonly agent: http.Agent;
  private readonly lib: typeof http | typeof https;
  private readonly retryMs: number;

  constructor(
    private readonly config: UbiquitiConsoleConfig,
    options: { retryMs?: number } = {},
  ) {
    this.retryMs = options.retryMs ?? 1_000;
    const { certificate } = config;
    if (config.url.startsWith('http:')) {
      this.lib = http;
      this.agent = new http.Agent({ keepAlive: true });
    } else if (certificate) {
      const { fingerprint256 } = new X509Certificate(certificate);
      this.lib = https;
      this.agent = new https.Agent({
        keepAlive: true,
        ca: certificate,
        // Trust exactly this certificate, even if it was issued by a CA that
        // is not given.
        allowPartialTrustChain: true,
        // A console's own certificate does not name its address, but being
        // that very certificate is proof enough. One issued by a given CA
        // still has to be for this host.
        checkServerIdentity: (host, peer) =>
          peer.fingerprint256 === fingerprint256
            ? undefined
            : tls.checkServerIdentity(host, peer),
      });
    } else {
      this.lib = https;
      this.agent = new https.Agent({ keepAlive: true });
    }
  }

  async getVersion(): Promise<string> {
    const { applicationVersion } = await this.get<{
      applicationVersion?: unknown;
    }>('/info');
    if (typeof applicationVersion !== 'string') {
      throw this.unavailable('the answer was not what a UniFi console sends');
    }
    return applicationVersion;
  }

  listSites(): Promise<ApiSite[]> {
    return this.getAll('/sites');
  }

  listDevices(siteId: string): Promise<ApiDevice[]> {
    return this.getAll(`/sites/${encodeURIComponent(siteId)}/devices`);
  }

  listClients(siteId: string): Promise<ApiClient[]> {
    return this.getAll(`/sites/${encodeURIComponent(siteId)}/clients`);
  }

  close() {
    this.agent.destroy();
  }

  private async getAll<T extends { id: string }>(path: string): Promise<T[]> {
    // By ID, as something can move to the next page between two requests.
    const items = new Map<string, T>();
    let offset = 0;
    for (;;) {
      const page = await this.get<ApiPage<T>>(
        `${path}?offset=${offset}&limit=${PAGE_SIZE}`,
      );
      if (!Array.isArray(page.data) || typeof page.totalCount !== 'number') {
        throw this.unavailable('the answer was not what a UniFi console sends');
      }
      page.data.forEach(item => items.set(item.id, item));
      offset += page.data.length;
      if (offset >= page.totalCount) {
        return [...items.values()];
      }
      if (page.data.length === 0) {
        throw this.unavailable('it gave an incomplete list');
      }
    }
  }

  private async get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await this.send(path);
      } catch (error) {
        throw this.unavailable(describeError(error as Error));
      }
      const { status, body, retryAfter } = response;
      if (status === 429 && attempt < MAX_RETRIES) {
        await sleep(
          Math.min(retryAfter ?? this.retryMs * 2 ** attempt, MAX_WAIT_MS),
        );
        continue;
      }
      if (status === 404 && path.startsWith('/sites/')) {
        throw new NotFoundError(
          `The UniFi console '${this.config.name}' no longer has this site`,
        );
      }
      if (status !== 200) {
        throw this.unavailable(describeStatus(status));
      }
      try {
        const json = JSON.parse(body);
        if (json && typeof json === 'object') {
          return json;
        }
      } catch {
        // reported below
      }
      throw this.unavailable('the answer was not what a UniFi console sends');
    }
  }

  private send(
    path: string,
  ): Promise<{ status: number; body: string; retryAfter?: number }> {
    return new Promise((resolve, reject) => {
      const request = this.lib.request(
        `${this.config.url}${BASE_PATH}${path}`,
        {
          agent: this.agent,
          headers: {
            accept: 'application/json',
            'x-api-key': this.config.apiKey,
          },
        },
      );
      const timer = setTimeout(
        () => request.destroy(new Error('timed out')),
        REQUEST_TIMEOUT_MS,
      );
      request.on('close', () => clearTimeout(timer));
      request.on('error', reject);
      request.on('response', response => {
        const chunks: Buffer[] = [];
        response.on('error', reject);
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => {
          const seconds = Number(response.headers['retry-after'] || NaN);
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
            ...(seconds >= 0 && { retryAfter: seconds * 1000 }),
          });
        });
      });
      request.end();
    });
  }

  private unavailable(reason: string) {
    return new ServiceUnavailableError(
      `Could not read the UniFi console '${this.config.name}': ${reason}`,
    );
  }
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) {
    return 'it refused the API key';
  }
  if (status === 404) {
    return 'it has no UniFi Network API; check `host` in config';
  }
  return status === 429
    ? 'it is getting too many requests'
    : `it answered with status ${status}`;
}

function describeError(error: Error & { code?: string }): string {
  return [
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  ].includes(error.code ?? '')
    ? 'its certificate is not trusted; check `certificate` in config'
    : error.message || error.code || 'the connection failed';
}
