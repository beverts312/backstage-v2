import { HumanDuration } from '@backstage/types';
import {
  DeviceCapability,
  DeviceChange,
  DeviceDescription,
  DeviceProviderInfo,
  DeviceState,
  SensorReadings,
} from '@beverts312/backstage-plugin-smart-home-common';

/**
 * Whether a provider works. `partial` is for when some devices can't be reached, such
 * as those of one bridge, and `not-linked` for when an admin has to link the account.
 *
 * @public
 */
export type DeviceProviderStatus = DeviceProviderInfo['status'];

/** What a device measures, and whether it can be reached. @public */
export interface DeviceReadings {
  reachable: boolean;
  readings: SensorReadings;
}

/**
 * What sensors measure. The backend follows it all the time, also while no one looks.
 *
 * @public
 */
export interface DeviceReadingsSource {
  /**
   * How often to ask, without going over the vendor's limits. From 1 second to 1 day,
   * and every minute by default.
   */
  pollInterval?: HumanDuration;
  /**
   * The latest readings of every device with the capability `sensor`. It may give what is
   * known already instead of asking the vendor, with the `observedAt` of when that was
   * last right. Throw if the vendor can't be reached.
   */
  getKnownReadings(): Promise<ReadonlyMap<string, DeviceReadings>>;
}

/** @public */
export interface DeviceSnapshot {
  data: Buffer;
  contentType: string;
  takenAt?: Date;
}

/** @public */
export interface DeviceLiveSession {
  /** The SDP answer, for the browser. */
  answer: string;
  /** To end it with. It never leaves the backend. */
  session: string;
  /** After about this long, the vendor ends it. */
  durationMs: number;
}

/** @public */
export interface DeviceCamera {
  /** The last image, or `undefined` if there is none. */
  getSnapshot(deviceId: string): Promise<DeviceSnapshot | undefined>;
  /** Only if some cameras have `live` in their capabilities. */
  live?: {
    /** @param offer - The SDP offer of the browser. */
    start(deviceId: string, offer: string): Promise<DeviceLiveSession>;
    /** It is fine if it has ended already. */
    end(session: string): Promise<void>;
  };
}

/** @public */
export type DeviceProviderEvent =
  /** Devices were added, removed or renamed, or can do something else now. */
  | { type: 'devices' }
  /**
   * The state of devices is different, also when that was done elsewhere. **Name each
   * capability that it is about**: it decides who is told, and that something
   * happened at a camera is not for everyone. For a recorder, that is `camera`.
   */
  | { type: 'state'; deviceIds: string[]; capabilities: DeviceCapability[] }
  /**
   * For vendors that push: everything that these devices measure, not only what changed.
   * Only for a provider with `readings`.
   */
  | { type: 'readings'; readings: ReadonlyMap<string, DeviceReadings> };

/**
 * Connects to the devices of one vendor. **It doesn't check permissions**: the smart home
 * backend does, and writes the audit log.
 *
 * Users see the messages of a `DeviceError`, `InputError`, `NotFoundError`,
 * `NotAllowedError` and `ConflictError`, so keep addresses and keys out of these. For any
 * other error, they only see that the vendor isn't available, and the reason is in the
 * log.
 *
 * Queues, rate limits and merging of changes are up to the provider.
 *
 * @public
 */
export interface DeviceProvider {
  /**
   * The `spec.provider` of its entities, such as `hue`. Up to 24 lowercase letters, digits
   * and dashes, and unique among the installed providers.
   */
  id: string;
  /** What to call it, such as `Philips Hue`. */
  title: string;

  /** Must not ask the vendor each time, as pages ask for it often. */
  getStatus(): DeviceProviderStatus | Promise<DeviceProviderStatus>;

  /**
   * All devices, and what they can do. **This decides which permissions they need**, and
   * not their entities. It is called for every request, so keep the answer for a while.
   */
  listDevices(): Promise<DeviceDescription[]>;

  /**
   * The state of some devices, only when someone asks for it. It may be from a cache.
   *
   * For a device whose state can't be had, give the error, which users see like those that
   * are thrown, or leave it out if there is no reason. Throw if it is the same for all.
   *
   * With `readings`, the part `sensor` is not used.
   */
  getStates(
    deviceIds: string[],
  ): Promise<ReadonlyMap<string, DeviceState | Error>>;

  /**
   * Makes a change that `normalizeDeviceChange` accepts, to a device with that capability,
   * and gives its new state. Throw an `InputError` for what this device doesn't support.
   */
  setState?(deviceId: string, change: DeviceChange): Promise<DeviceState>;

  /** Required if there are devices with the capability `camera`. */
  camera?: DeviceCamera;

  /**
   * For sensors. Without it, what they measure is only asked for with `getStates`, and
   * nobody is told of changes that the provider doesn't tell itself.
   */
  readings?: DeviceReadingsSource;

  /**
   * Calls `listener` when something is different. Reconnecting is up to the provider.
   * Returns a function that stops it.
   */
  subscribe?(listener: (event: DeviceProviderEvent) => void): () => void;
}
