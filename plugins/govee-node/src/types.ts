import {
  LightCapabilities,
  LightState,
  LightStateChange,
} from '@beverts312/backstage-plugin-smart-home-common';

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

/**
 * The lights of the Govee account in config. What is known of them is shared
 * by every plugin in the backend, to stay within Govee's request limits.
 *
 * Methods throw a `ServiceUnavailableError` when Govee can't be used, a
 * `GoveeRateLimitError` when it had too many requests, and a `NotFoundError`
 * for a light that does not exist.
 *
 * @public
 */
export interface GoveeService {
  /** Whether `govee.apiKey` is set. Without it, there are no lights. */
  isConfigured(): boolean;

  /** Can be a few minutes old. */
  listLights(): Promise<GoveeLight[]>;

  /**
   * The state of a light. A change made elsewhere, such as in the Govee Home
   * app, can take a minute or more to show.
   */
  getState(deviceId: string): Promise<GoveeState>;

  /**
   * Changes a light, and gives its new state. Throws an `InputError` if it
   * cannot do what is asked, and a `GoveeCommandError` if Govee refuses.
   *
   * Changes are sent as fast as Govee allows. A change that is still waiting
   * is merged with a later one for the same light.
   */
  setState(deviceId: string, change: GoveeStateChange): Promise<GoveeState>;

  /**
   * Calls `listener` when something turns out to be different. Govee does not
   * tell about changes made elsewhere, so those are only noticed when a plugin
   * asks for the state or the lights. Returns a function to stop.
   */
  subscribe(listener: (event: GoveeEvent) => void): () => void;
}
