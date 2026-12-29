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
 * A device in the catalog, and what it last said of itself. That is missing if
 * it hasn't answered since the backend started.
 *
 * @public
 */
export interface KasaDevice {
  /** The entity it is in the catalog, such as `resource:default/desk-lamp`. */
  entityRef: string;
  /** The title of the entity, or else its name. */
  name: string;
  /** Whether it must never be switched. A strip: also if an outlet mustn't. */
  protected: boolean;
  /** False when it doesn't answer. The rest is then what was last known. */
  reachable: boolean;
  /** When it last answered, as an ISO 8601 time. */
  lastSeenAt?: string;
  type?: KasaDeviceType;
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
  entityRefs: string[];
}
