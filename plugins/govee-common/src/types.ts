import {
  LightCapabilities,
  LightState,
  LightStateChange,
} from '@beverts312/backstage-plugin-lights-common';

/** What can be set on a light. @public */
export type GoveeCapabilities = LightCapabilities;

/** The state of a light. @public */
export type GoveeState = LightState;

/** A change to make to a light. @public */
export type GoveeStateChange = LightStateChange;

/**
 * A light. This says what it is, not whether it is on.
 *
 * @public
 */
export interface GoveeLight {
  /** Govee's ID, such as `AA:BB:CC:DD:EE:FF:00:11`. It never changes. */
  deviceId: string;
  /** The name given in the Govee Home app. */
  name: string;
  /** Such as `H6199`. */
  model: string;
  capabilities: GoveeCapabilities;
}

/**
 * Something that is different from what was known:
 *
 * - `state`: the state of these lights
 * - `lights`: a light was added, removed or renamed
 *
 * @public
 */
export type GoveeEvent =
  | { type: 'state'; deviceIds: string[] }
  | { type: 'lights' };
