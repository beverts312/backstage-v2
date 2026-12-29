/** What kind of device it is. @public */
export type KasaDeviceType =
  | 'plug'
  | 'power-strip'
  /** One outlet of a power strip, or of a plug with several. */
  | 'outlet'
  | 'switch'
  | 'dimmer';

/**
 * A device, or one outlet of a strip. This says what it is, not whether it is
 * on.
 *
 * @public
 */
export interface KasaDevice {
  /** Kasa's ID. A rename or another address doesn't change it. */
  deviceId: string;
  type: KasaDeviceType;
  /** The name given in the Kasa app. */
  name: string;
  /** Such as `HS220`. */
  model: string;
  /** As `00:00:5e:00:53:31`. An outlet has that of its strip. */
  macAddress?: string;
  firmware?: string;
  hardware?: string;
  /** Whether it has a brightness. */
  dimmable: boolean;
  /** Whether config says that it must never be switched. */
  protected: boolean;
  /** For an outlet: the device ID of its strip. */
  stripId?: string;
  /** For an outlet: which one it is, from 1. */
  outlet?: number;
}

/** @public */
export interface KasaState {
  /** For a strip: whether any of its outlets is. */
  on: boolean;
  /** 1 to 100, only for dimmers. Also known while it is off. */
  brightness?: number;
  /** False when it doesn't answer. The rest is then what was last known. */
  reachable: boolean;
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
}

/**
 * Something that is different from what was known:
 *
 * - `state`: the state of these devices and outlets
 * - `devices`: one was added, removed, renamed or updated
 *
 * @public
 */
export type KasaEvent =
  | { type: 'state'; deviceIds: string[] }
  | { type: 'devices' };
