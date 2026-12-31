/** What kind of device it is. @public */
export type KasaDeviceType = 'plug' | 'power-strip' | 'switch' | 'dimmer';

/** One outlet of a power strip, or of a plug with several. @public */
export interface KasaOutlet {
  /** Which one it is, from 1. */
  outlet: number;
  /** The name given in the Kasa app. */
  name: string;
  on: boolean;
  /** Whether it must never be switched. */
  protected: boolean;
}

/**
 * A device, and what it last said of itself. That is missing if it hasn't answered
 * since the backend started.
 *
 * @public
 */
export interface KasaDevice {
  /** Its MAC address, as in its `KasaDeviceSource`. */
  deviceId: string;
  name: string;
  /** Whether it must never be switched. A strip: also if an outlet mustn't. */
  protected: boolean;
  /** False when it doesn't answer. The rest is then what was last known. */
  reachable: boolean;
  /** When it last answered, as an ISO 8601 time. */
  lastSeenAt?: string;
  /** What it says that it is, or else what its source says. */
  type: KasaDeviceType;
  /** Such as `HS220`. */
  model?: string;
  firmware?: string;
  hardware?: string;
  /** How strong its Wi-Fi is, such as -55. Below about -75 is weak. */
  signalDbm?: number;
  /** For a strip: whether any of its outlets is. */
  on?: boolean;
  /** 1 to 100, only for dimmers. Also known while it is off. */
  brightness?: number;
  /** Only for strips. */
  outlets?: KasaOutlet[];
}

/**
 * A change to make. What is left out stays as it is, except that setting a
 * brightness also turns the device on.
 *
 * @public
 */
export interface KasaStateChange {
  on?: boolean;
  /** 1 to 100. */
  brightness?: number;
  /** Which outlet of a strip to switch, from 1. All of them if left out. */
  outlet?: number;
}

/**
 * These devices are different from what was known, or are new or gone. How
 * strong the Wi-Fi is, and when they last answered, doesn't count.
 *
 * @public
 */
export interface KasaEvent {
  deviceIds: string[];
}

/** A device to connect to. @public */
export interface KasaDeviceSource {
  /**
   * Its MAC address, as `00:00:5e:00:53:31`. Only a device that says it has this one is
   * ever used.
   */
  deviceId: string;
  name: string;
  /** What it is thought to be, until it has answered. */
  type: KasaDeviceType;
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
  setState(deviceId: string, change: KasaStateChange): Promise<KasaDevice>;

  /** Calls `listener` for every event. Returns a function to stop. */
  subscribe(listener: (event: KasaEvent) => void): () => void;
}
