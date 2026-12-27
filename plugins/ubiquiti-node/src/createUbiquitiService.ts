import { LoggerService } from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { NotFoundError } from '@backstage/errors';
import {
  getUbiquitiDeviceType,
  normalizeMacAddress,
  UbiquitiClientType,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { readUbiquitiConfig } from './config';
import { ApiSite, NetworkApi } from './NetworkApi';
import { SharedCache } from './SharedCache';
import { UbiquitiService } from './types';

const CACHE_MS = 10_000;

/** The oldest version whose API was checked. */
const OLDEST_VERSION = [9, 1];

const CLIENT_TYPES: Record<string, UbiquitiClientType> = {
  WIRED: 'wired',
  WIRELESS: 'wireless',
  VPN: 'vpn',
  TELEPORT: 'teleport',
};

function isTooOld(version: string): boolean {
  const [major, minor = 0] = version.split('.').map(Number);
  return (
    major < OLDEST_VERSION[0] ||
    (major === OLDEST_VERSION[0] && minor < OLDEST_VERSION[1])
  );
}

/**
 * Reads the consoles in `ubiquiti.consoles`. Plugins should use
 * `ubiquitiServiceRef`, which shares the connections. Call `stop` when done.
 *
 * @public
 */
export function createUbiquitiService(options: {
  config: Config;
  logger: LoggerService;
  /** How long answers are shared. Defaults to 10 seconds. */
  cacheMs?: number;
}): UbiquitiService & { stop(): void } {
  const { logger } = options;
  const cache = new SharedCache(options.cacheMs ?? CACHE_MS);
  const skipped = new Set<string>();
  let stopped = false;

  const consoles = new Map(
    readUbiquitiConfig(options.config).map(config => [
      config.name,
      new NetworkApi(config),
    ]),
  );

  // Not awaited: the backend should start when a console is offline.
  consoles.forEach((api, name) =>
    api.getVersion().then(
      version => {
        if (isTooOld(version)) {
          logger.error(
            `The UniFi console '${name}' has Network ${version}, which is too old. Update it to ${OLDEST_VERSION.join(
              '.',
            )} or later.`,
          );
        } else {
          logger.info(`The UniFi console '${name}' has Network ${version}`);
        }
      },
      error => {
        if (!stopped) logger.warn(error.message);
      },
    ),
  );

  const find = (name: string) => {
    const api = consoles.get(name);
    if (!api) {
      throw new NotFoundError(`No UniFi console named '${name}' is configured`);
    }
    return api;
  };

  const sitesOf = (name: string): Promise<ApiSite[]> => {
    const api = find(name);
    return cache.get(JSON.stringify([name]), () => api.listSites());
  };

  /** Loads one of a site's lists, or shares one that was just loaded. */
  const load = async <T>(
    { console: name, site }: UbiquitiSiteRef,
    list: string,
    request: (api: NetworkApi, siteId: string) => Promise<T>,
  ): Promise<T> => {
    const found = (await sitesOf(name)).find(
      ({ internalReference }) => internalReference === site,
    );
    if (!found) {
      throw new NotFoundError(
        `The UniFi console '${name}' has no site '${site}'`,
      );
    }
    return cache.get(JSON.stringify([name, site, list]), () =>
      request(find(name), found.id),
    );
  };

  return {
    listConsoles: () => [...consoles.keys()].map(name => ({ name })),

    async listSites(name) {
      return (await sitesOf(name)).map(site => ({
        console: name,
        site: site.internalReference,
        name: site.name,
      }));
    },

    async listDevices({ console: name, site }) {
      const devices = await load(
        { console: name, site },
        'devices',
        (api, id) => api.listDevices(id),
      );
      return devices.flatMap(device => {
        const type = getUbiquitiDeviceType(device.features ?? []);
        const macAddress = normalizeMacAddress(device.macAddress ?? '');
        if (!type || !macAddress) {
          if (!skipped.has(device.id)) {
            skipped.add(device.id);
            logger.info(
              `Left out the UniFi device '${device.name}' (${device.model}): it is not a router, switch or access point`,
            );
          }
          return [];
        }
        return [
          {
            console: name,
            site,
            id: device.id,
            type,
            macAddress,
            name: device.name,
            model: device.model,
            ipAddress: device.ipAddress,
            state: device.state,
            firmwareVersion: device.firmwareVersion,
          },
        ];
      });
    },

    async listClients({ console: name, site }) {
      const clients = await load(
        { console: name, site },
        'clients',
        (api, id) => api.listClients(id),
      );
      return clients.map(client => ({
        console: name,
        site,
        id: client.id,
        name: client.name,
        type: CLIENT_TYPES[client.type] ?? 'other',
        macAddress: normalizeMacAddress(client.macAddress ?? ''),
        ipAddress: client.ipAddress,
        connectedAt: client.connectedAt,
        uplinkDeviceId: client.uplinkDeviceId,
      }));
    },

    stop() {
      stopped = true;
      consoles.forEach(api => api.close());
    },
  };
}
