import { LoggerService } from '@backstage/backend-plugin-api';
import { KasaProtection } from './config';
import { DeviceInfo } from './sysinfo';

/**
 * Knows what must not be switched. It goes by MAC address, so it follows a
 * device to another address. In doubt, something is protected.
 */
export class Protection {
  private readonly warned = new Set<string>();

  constructor(
    private readonly entries: KasaProtection[],
    private readonly logger: LoggerService,
  ) {}

  /** `outlet` is from 1. Without it, this is about the whole device. */
  isProtected(info: DeviceInfo, outlet?: number): boolean {
    if (!this.entries.length) {
      return false;
    }
    const { macAddress, outlets, model } = info;
    if (!macAddress) {
      this.warnOnce(
        `A Kasa ${model} doesn't say its MAC address, so it is protected`,
      );
      return true;
    }
    const own = this.entries.filter(entry => entry.macAddress === macAddress);
    const unknown = own.find(entry => (entry.outlet ?? 0) > outlets.length);
    if (unknown) {
      this.warnOnce(
        `kasa.protected has outlet ${unknown.outlet} of ${macAddress}, which only has ${outlets.length}, so all of it is protected`,
      );
      return true;
    }
    return own.some(
      entry =>
        // Switching a strip switches each of its outlets.
        outlet === undefined ||
        entry.outlet === undefined ||
        entry.outlet === outlet,
    );
  }

  /** Warns about entries that protect nothing, once every device is known. */
  check(infos: DeviceInfo[]) {
    for (const { macAddress } of this.entries) {
      if (!infos.some(info => info.macAddress === macAddress)) {
        this.warnOnce(
          `kasa.protected has ${macAddress}, but no Kasa device in kasa.hosts has that MAC address`,
        );
      }
    }
  }

  private warnOnce(message: string) {
    if (!this.warned.has(message)) {
      this.warned.add(message);
      this.logger.warn(message);
    }
  }
}
