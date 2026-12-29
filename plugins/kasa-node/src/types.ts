import {
  KasaDevice,
  KasaEvent,
  KasaState,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';

/** An address in config, and whether the device there answers. @public */
export interface KasaHostStatus {
  /** As in `kasa.hosts`, without the port. */
  host: string;
  /** `connecting` is only until the first answer after the start. */
  connection: 'connecting' | 'connected' | 'offline';
  /**
   * The device there. Missing if it hasn't answered since the backend started,
   * so nothing is known about it.
   */
  deviceId?: string;
  /** Why it is offline. */
  error?: string;
  /** When it last answered, as an ISO 8601 time. */
  lastSeenAt?: string;
  /** How strong its Wi-Fi is, such as -55. Below about -75 is weak. */
  signalDbm?: number;
}

/**
 * The Kasa devices in config. Every plugin in the backend shares what is known
 * of them, and one connection to each. They are asked for their state all the
 * time, so reading it is cheap.
 *
 * An outlet of a power strip is a device of its own.
 *
 * @public
 */
export interface KasaService {
  /**
   * The addresses in config, or an empty list. While one has no `deviceId`,
   * `listDevices` is not complete.
   */
  listHosts(): KasaHostStatus[];

  /** Every device that answered since the start, also if it is offline now. */
  listDevices(): Promise<KasaDevice[]>;

  /**
   * The state of a device. If it is offline, `reachable` is false and the rest
   * is what was last known. Throws a `NotFoundError` if there is no such device,
   * or a `ServiceUnavailableError` if it may be one that hasn't answered yet.
   */
  getState(deviceId: string): Promise<KasaState>;

  /**
   * Switches a device, and gives its new state. For a strip, that is every
   * outlet. Throws:
   *
   * - a `NotAllowedError` if the device is protected, or an outlet of the strip
   * - an `InputError` if it can't do what is asked
   * - a `ServiceUnavailableError` if it can't be reached
   * - a `KasaCommandError` if it refuses
   *
   * A change that is still waiting is merged with a later one for the same
   * device.
   */
  setState(deviceId: string, change: KasaStateChange): Promise<KasaState>;

  /** Calls `listener` for every event. Returns a function to stop. */
  subscribe(listener: (event: KasaEvent) => void): () => void;
}
