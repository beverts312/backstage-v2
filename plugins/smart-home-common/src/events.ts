import { DeviceCapability } from './constants';

/**
 * The signals channel that tells what changed. Its messages are `SmartHomeEvent`s.
 * Those about sensors and cameras only go to who may see these.
 *
 * @public
 */
export const SMART_HOME_SIGNALS_CHANNEL = 'smart-home';

/** The most devices to ask about in one request. @public */
export const MAX_DEVICES_PER_REQUEST = 200;

/** Which device something is, as in the `spec` of its entity. @public */
export interface DeviceId {
  /** The ID of the provider that connects to it. */
  provider: string;
  /** The provider's own ID of the device. */
  deviceId: string;
}

/**
 * What the API would now say something else about. It doesn't say what, so ask the
 * API, which checks permissions.
 *
 * @public
 */
export type SmartHomeEvent =
  /** Some were added, removed or renamed. */
  | { type: 'devices' }
  | { type: 'state'; capabilities: DeviceCapability[]; devices: DeviceId[] };
