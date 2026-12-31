import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  KASA_PROVIDER_ID,
  KasaDeviceSource,
  KasaDeviceType,
} from '@beverts312/backstage-plugin-kasa-node';
import {
  DEVICE_KIND,
  DeviceSpec,
  getDeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { normalizeMacAddress } from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';

type Protected = KasaDeviceSource['protected'];

/** What either of them protects. */
function protectBoth(a: Protected, b: Protected): Protected {
  if (a === true || b === true) {
    return true;
  }
  const outlets = new Set([...(a || []), ...(b || [])]);
  return outlets.size > 0 && [...outlets].sort((x, y) => x - y);
}

/** Only until the device says itself what it is. */
function typeOf({ capabilities, type }: DeviceSpec): KasaDeviceType {
  if (capabilities.includes('light')) {
    return 'dimmer';
  }
  return type === 'power-strip' || type === 'switch' ? type : 'plug';
}

/**
 * Finds the Kasa devices: which there are in the catalog, and where they are in
 * UniFi, by MAC address.
 */
export class KasaDeviceFinder {
  private readonly warned = new Set<string>();

  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      logger: LoggerService;
      ubiquiti: UbiquitiService;
    },
  ) {}

  /**
   * Throws if the catalog can't be read. If a UniFi console can't be, its
   * devices are given without an address.
   */
  async find(): Promise<KasaDeviceSource[]> {
    const { auth, catalog } = this.options;
    const { items } = await catalog.getEntities(
      {
        filter: { kind: DEVICE_KIND, 'spec.provider': KASA_PROVIDER_ID },
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      },
      { credentials: await auth.getOwnServiceCredentials() },
    );
    const devices = this.readEntities(items);
    if (!devices.length) {
      return [];
    }
    const addresses = await this.findAddresses();
    return devices.map(device => ({
      ...device,
      host: addresses.get(device.deviceId),
    }));
  }

  private readEntities(entities: Entity[]): KasaDeviceSource[] {
    const devices = new Map<string, Omit<KasaDeviceSource, 'protected'>>();
    /** Also of entities that are left out, so that none undoes what another says. */
    const protection = new Map<string, Protected>();
    const sorted = entities
      .map(entity => ({ entity, entityRef: stringifyEntityRef(entity) }))
      .sort((a, b) => (a.entityRef < b.entityRef ? -1 : 1));
    for (const { entity, entityRef } of sorted) {
      const parsed = getDeviceSpec(entity);
      const given = entity.spec?.deviceId;
      const deviceId = normalizeMacAddress(String(given));
      if (!parsed || !deviceId) {
        this.warnOnce(
          `Left out the Kasa device ${entityRef}: its spec.deviceId has to be its MAC address`,
        );
        continue;
      }
      protection.set(
        deviceId,
        protectBoth(
          protection.get(deviceId) ?? false,
          // In doubt, it is protected.
          parsed.success ? parsed.data.protected : true,
        ),
      );
      if (!parsed.success) {
        this.warnOnce(
          `Left out the Kasa device ${entityRef}: ${parsed.errors.join('; ')}`,
        );
      } else if (given !== deviceId) {
        this.warnOnce(
          `Left out the Kasa device ${entityRef}: write its spec.deviceId as '${deviceId}'`,
        );
      } else if (!devices.has(deviceId)) {
        const { name, title } = entity.metadata;
        devices.set(deviceId, {
          deviceId,
          name: title ?? name,
          type: typeOf(parsed.data),
        });
      }
    }
    return [...devices.values()].map(device => ({
      ...device,
      protected: protection.get(device.deviceId) ?? true,
    }));
  }

  /** The IP addresses of all UniFi clients, by MAC address. */
  private async findAddresses(): Promise<Map<string, string>> {
    const { logger, ubiquiti } = this.options;
    const consoles = ubiquiti.listConsoles();
    if (!consoles.length) {
      this.warnOnce(
        "Can't find the addresses of Kasa devices: there is no console in ubiquiti.consoles",
      );
    }
    const addresses = new Map<string, string>();
    await Promise.all(
      consoles.map(async console => {
        try {
          const sites = await ubiquiti.listSites(console.name);
          const clients = await Promise.all(
            sites.map(site => ubiquiti.listClients(site)),
          );
          for (const { macAddress, ipAddress } of clients.flat()) {
            if (macAddress && ipAddress) {
              addresses.set(macAddress, ipAddress);
            }
          }
        } catch (error) {
          logger.warn(
            `Can't look for Kasa devices on the UniFi console '${
              console.name
            }': ${(error as Error).message}`,
          );
        }
      }),
    );
    return addresses;
  }

  private warnOnce(message: string) {
    if (!this.warned.has(message)) {
      this.warned.add(message);
      this.options.logger.warn(message);
    }
  }
}
