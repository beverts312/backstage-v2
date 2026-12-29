import { AuthService, LoggerService } from '@backstage/backend-plugin-api';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  isKasaDevice,
  KASA_DEVICE_ANNOTATION,
  KASA_PROTECTED_ANNOTATION,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaDeviceSource } from '@beverts312/backstage-plugin-kasa-node';
import {
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';

/** Reads the annotation, or gives `undefined` if it isn't valid. */
export function parseProtected(
  value: string | undefined,
): boolean | number[] | undefined {
  const text = value?.trim();
  if (text === undefined || text === 'false') {
    return false;
  }
  if (text === 'true') {
    return true;
  }
  return /^[1-9]\d*(\s*,\s*[1-9]\d*)*$/.test(text)
    ? text.split(',').map(Number)
    : undefined;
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
        filter: { [`metadata.annotations.${KASA_DEVICE_ANNOTATION}`]: 'true' },
        fields: ['kind', 'metadata'],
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
      host: addresses.get(device.macAddress),
    }));
  }

  private readEntities(entities: Entity[]): KasaDeviceSource[] {
    const devices = new Map<string, KasaDeviceSource>();
    const sorted = entities
      .filter(isKasaDevice)
      .map(entity => ({ entity, entityRef: stringifyEntityRef(entity) }))
      .sort((a, b) => (a.entityRef < b.entityRef ? -1 : 1));
    for (const { entity, entityRef } of sorted) {
      const { annotations = {}, name, title } = entity.metadata;
      const macAddress = normalizeMacAddress(
        annotations[UBIQUITI_CLIENT_MAC_ANNOTATION] ?? '',
      );
      if (!macAddress) {
        this.warnOnce(
          `Left out the Kasa device ${entityRef}: it needs its MAC address in ${UBIQUITI_CLIENT_MAC_ANNOTATION}`,
        );
        continue;
      }
      const value = annotations[KASA_PROTECTED_ANNOTATION];
      const isProtected = parseProtected(value);
      if (isProtected === undefined) {
        this.warnOnce(
          `All of ${entityRef} is protected, as '${value}' in ${KASA_PROTECTED_ANNOTATION} is neither true nor outlet numbers such as 1,3`,
        );
      }
      const device = {
        entityRef,
        name: title ?? name,
        macAddress,
        protected: isProtected ?? true,
      };
      const other = devices.get(macAddress);
      if (other) {
        this.warnOnce(
          `Left out ${entityRef}: it has the same MAC address as ${other.entityRef}`,
        );
        // Otherwise this could undo the protection that it asks for.
        if (device.protected !== false) {
          other.protected = true;
        }
        continue;
      }
      devices.set(macAddress, device);
    }
    return [...devices.values()];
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
