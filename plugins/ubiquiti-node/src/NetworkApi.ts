import { NotFoundError } from '@backstage/errors';
import { UbiquitiConsoleConfig } from './config';
import { UbiquitiConsoleConnection } from './UbiquitiConsoleConnection';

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
/** The most the API allows. */
const PAGE_SIZE = 200;

/**
 * Reads the UniFi Network API of one console. A site that is gone is a
 * `NotFoundError`, and every other failure a `ServiceUnavailableError`. None
 * includes the API key.
 */
export class NetworkApi {
  private readonly connection: UbiquitiConsoleConnection;

  constructor(
    private readonly config: UbiquitiConsoleConfig,
    options: { retryMs?: number } = {},
  ) {
    this.connection = new UbiquitiConsoleConnection(config, options);
  }

  async getVersion(): Promise<string> {
    const { applicationVersion } = await this.get<{
      applicationVersion?: unknown;
    }>('/info');
    if (typeof applicationVersion !== 'string') {
      throw this.connection.unavailable(
        'the answer was not what a UniFi console sends',
      );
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
    this.connection.close();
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
        throw this.connection.unavailable(
          'the answer was not what a UniFi console sends',
        );
      }
      page.data.forEach(item => items.set(item.id, item));
      offset += page.data.length;
      if (offset >= page.totalCount) {
        return [...items.values()];
      }
      if (page.data.length === 0) {
        throw this.connection.unavailable('it gave an incomplete list');
      }
    }
  }

  private async get<T extends object>(path: string): Promise<T> {
    try {
      return await this.connection.getJson<T>(`${BASE_PATH}${path}`);
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        throw error;
      }
      if (path.startsWith('/sites/')) {
        throw new NotFoundError(
          `The UniFi console '${this.config.name}' no longer has this site`,
        );
      }
      throw this.connection.unavailable(
        'it has no UniFi Network API; check `host` in config',
      );
    }
  }
}
