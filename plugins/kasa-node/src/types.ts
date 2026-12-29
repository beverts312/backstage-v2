import {
  KasaDevice,
  KasaEvent,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';

/** A device to connect to. @public */
export interface KasaDeviceSource {
  /** The entity it is in the catalog. */
  entityRef: string;
  name: string;
  /** Only a device that says it has this MAC address is ever used. */
  macAddress: string;
  /**
   * Its IP address or host name, with an optional port. If it isn't known now,
   * the last one is used.
   */
  host?: string;
  /** Whether it must never be switched, or which of its outlets. */
  protected: boolean | number[];
}

/**
 * Connections to Kasa devices. They are asked for their state all the time, so
 * reading it is cheap.
 *
 * @public
 */
export interface KasaService {
  /** Sets which devices there are, in place of those from the last time. */
  setDevices(devices: KasaDeviceSource[]): void;

  /** Every device, also those that never answered. */
  listDevices(): KasaDevice[];

  /**
   * Switches a device, and gives it as it is then. For a strip, that is every
   * outlet, or the one in the change. Throws:
   *
   * - a `NotFoundError` if there is no such device
   * - a `NotAllowedError` if it is protected, or an outlet of the strip
   * - an `InputError` if it can't do what is asked
   * - a `ServiceUnavailableError` if it can't be reached
   * - a `KasaCommandError` if it refuses
   *
   * A change that is still waiting is merged with a later one for the same
   * device and outlet.
   */
  setState(entityRef: string, change: KasaStateChange): Promise<KasaDevice>;

  /** Calls `listener` for every event. Returns a function to stop. */
  subscribe(listener: (event: KasaEvent) => void): () => void;
}
