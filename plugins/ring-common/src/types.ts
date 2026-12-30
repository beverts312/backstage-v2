/** @public */
export type RingDeviceType = 'camera' | 'doorbell';

/** A doorbell or camera. @public */
export interface RingDevice {
  type: RingDeviceType;
  /** Ring's ID. Upper and lower case matter. */
  deviceId: string;
  /** The name given in the Ring app. */
  name: string;
  online: boolean;
  /** When it last checked in, as an ISO 8601 time. This can be hours ago. */
  lastSeenAt?: string;
  /** Whether it has a battery. Watching live uses it up faster. */
  hasBattery: boolean;
}

/** What Ring keeps a recording of. `live` is someone watching. @public */
export type RingEventKind = 'motion' | 'ding' | 'live';

/** What was seen. @public */
export type RingDetection = 'person' | 'vehicle' | 'animal' | 'other';

/**
 * An event that is over, with its recording. Ring doesn't say here what was seen, only
 * when the motion starts, in a `RingEvent`.
 *
 * @public
 */
export interface RingRecordedEvent {
  id: string;
  deviceId: string;
  kind: RingEventKind;
  /** ISO 8601 times of the recording. */
  start: string;
  end: string;
  /**
   * How much of the recording is from before the event. Undefined if there is none, or
   * none yet: it can come up to 2 minutes after the end, and `start` is then earlier.
   */
  prerollMs?: number;
}

/**
 * Something that just happened:
 *
 * - `motion` and `ding`: at a device. Its recording comes later
 * - `status`: a device went online or offline
 * - `devices`: a device was added or removed
 * - `link`: the account was linked or unlinked, or can be used from now on
 *
 * @public
 */
export type RingEvent =
  | { type: 'motion'; deviceId: string; at: string; detection: RingDetection }
  | { type: 'ding'; deviceId: string; at: string }
  | { type: 'status'; deviceId: string; online: boolean }
  | { type: 'devices' }
  | { type: 'link' };

/**
 * Whether there is a Ring account to use:
 *
 * - `off`: Ring isn't set up in the config
 * - `not-linked`: no account was linked
 * - `expired`: Ring doesn't accept the link any more, so it has to be linked again
 *
 * @public
 */
export type RingLinkStatus = 'off' | 'not-linked' | 'expired' | 'linked';

/**
 * What open pages are told on `RING_SIGNALS_CHANNEL`: that something happened, but not
 * what. Only readers and admins get it.
 *
 * @public
 */
export interface RingSignal {
  /** `export` is for a recording that is copied to a bucket. */
  type: RingEvent['type'] | 'export';
  deviceId?: string;
}
