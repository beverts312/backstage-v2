import http, { IncomingMessage, ServerResponse } from 'http';
import https from 'https';
import { AddressInfo } from 'net';
import { FAKE_UNIFI, fakeSites } from './fixtures';

/** A device, as the API lists it. @public */
export interface FakeUnifiDevice {
  id: string;
  name: string;
  model: string;
  supported: boolean;
  macAddress: string;
  ipAddress: string;
  state: string;
  firmwareVersion?: string;
  firmwareUpdatable: boolean;
  features: string[];
  interfaces: string[];
}

/** A connected client, as the API lists it. @public */
export interface FakeUnifiClient {
  id: string;
  type: string;
  name: string;
  connectedAt: string;
  ipAddress?: string;
  access: { type: string };
  macAddress?: string;
  uplinkDeviceId?: string;
}

/** Options for a {@link FakeUnifiConsole}. @public */
export interface FakeUnifiConsoleOptions {
  /** The version of UniFi Network it says it has. */
  version?: string;
  /** Gives fewer items in a page than asked for, down from UniFi's 200. */
  maxPageSize?: number;
}

/** A fake console that is listening. @public */
export interface RunningFakeUnifiConsole {
  url: string;
  close(): Promise<void>;
}

const BASE_PATH = '/proxy/network/integration/v1';
const DEFAULT_PAGE_SIZE = 25;

/**
 * Behaves like a UniFi console for the part of its Network API that the
 * Ubiquiti plugins use: its version, sites, devices and connected clients.
 * What is on it is in {@link FAKE_UNIFI}.
 *
 * Use `listen` for a server of its own, or mount `handler` in another one.
 *
 * @public
 */
export class FakeUnifiConsole {
  /** The paths asked for, without the API's base path, oldest first. */
  readonly requests: string[] = [];

  private readonly sites = fakeSites();
  private readonly version: string;
  private readonly maxPageSize: number;
  private refusals = 0;

  constructor(options: FakeUnifiConsoleOptions = {}) {
    this.version = options.version ?? '10.3.58';
    this.maxPageSize = options.maxPageSize ?? 200;
  }

  /** Handles a request; paths are relative to where it is mounted. */
  readonly handler = (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const fail = (status: number, message: string) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          statusCode: status,
          statusName: http.STATUS_CODES[status]!.toUpperCase().replace(
            /\W/g,
            '_',
          ),
          message,
          timestamp: new Date().toISOString(),
          requestPath: url.pathname,
        }),
      );
    };

    if (!url.pathname.startsWith(`${BASE_PATH}/`)) {
      fail(404, 'Not found');
      return;
    }
    const path = url.pathname.slice(BASE_PATH.length);
    this.requests.push(path);
    if (request.headers['x-api-key'] !== FAKE_UNIFI.apiKey) {
      fail(401, 'Unauthorized');
      return;
    }
    if (this.refusals > 0) {
      this.refusals--;
      response.setHeader('retry-after', '0');
      fail(429, 'Too many requests');
      return;
    }
    if (request.method !== 'GET') {
      fail(405, 'This fake can only be read');
      return;
    }

    const body = this.answer(path, url.searchParams);
    if (body) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    } else {
      fail(404, 'Not found');
    }
  };

  /** Listens on a free port of this machine, with TLS if given a key. */
  async listen(tls?: {
    key: string;
    cert: string;
  }): Promise<RunningFakeUnifiConsole> {
    const server = tls
      ? https.createServer(tls, this.handler)
      : http.createServer(this.handler);
    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    return {
      url: `${tls ? 'https' : 'http'}://127.0.0.1:${port}`,
      close: () =>
        new Promise(resolve => {
          server.close(() => resolve());
          server.closeAllConnections();
        }),
    };
  }

  /** Answers the next requests with status 429. */
  refuseRequests(count: number) {
    this.refusals = count;
  }

  /** Renames a site, given its ID, as an admin would in UniFi. */
  renameSite(siteId: string, name: string) {
    this.site(siteId).name = name;
  }

  /** Changes a device, such as its `name` or `state`, given its ID. */
  updateDevice(deviceId: string, update: Partial<Omit<FakeUnifiDevice, 'id'>>) {
    const devices = this.sites.flatMap(site => site.devices);
    Object.assign(find(devices, deviceId), update);
  }

  /** Removes a device, as when an admin forgets it in UniFi. */
  removeDevice(deviceId: string) {
    this.sites.forEach(site => {
      site.devices = site.devices.filter(({ id }) => id !== deviceId);
    });
  }

  /** Connects a client to a site. */
  connectClient(siteId: string, client: FakeUnifiClient) {
    this.site(siteId).clients.push(client);
  }

  /** Disconnects a client, given its ID. The API then no longer lists it. */
  disconnectClient(clientId: string) {
    this.sites.forEach(site => {
      site.clients = site.clients.filter(({ id }) => id !== clientId);
    });
  }

  private site(siteId: string) {
    return find(this.sites, siteId);
  }

  private answer(path: string, query: URLSearchParams): object | undefined {
    if (path === '/info') {
      return { applicationVersion: this.version };
    }
    if (path === '/sites') {
      return this.page(
        this.sites.map(({ id, internalReference, name }) => ({
          id,
          internalReference,
          name,
        })),
        query,
      );
    }
    const [, siteId, list] =
      path.match(/^\/sites\/([^/]+)\/(devices|clients)$/) ?? [];
    const site = this.sites.find(({ id }) => id === siteId);
    return site && this.page(site[list as 'devices' | 'clients'], query);
  }

  private page(items: object[], query: URLSearchParams) {
    const offset = Number(query.get('offset') ?? 0);
    const limit = Math.min(
      Number(query.get('limit') ?? DEFAULT_PAGE_SIZE),
      this.maxPageSize,
    );
    const data = items.slice(offset, offset + limit);
    return {
      offset,
      limit,
      count: data.length,
      totalCount: items.length,
      data,
    };
  }
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find(candidate => candidate.id === id);
  if (!item) {
    throw new Error(`The fake UniFi console has nothing with ID '${id}'`);
  }
  return item;
}
