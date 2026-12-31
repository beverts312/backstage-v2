import {
  ThermostatCapabilities,
  ThermostatChange,
  ThermostatState,
} from '@beverts312/backstage-plugin-smart-home-common';

/**
 * A thermostat. This says what it is, not how warm it is.
 *
 * @public
 */
export interface NestThermostat extends ThermostatCapabilities {
  /** Google's ID. It is long, and upper and lower case matter. */
  deviceId: string;
  /** The name given in the app, or else the room. */
  name: string;
  /** The room it is in, by its name in the app. */
  room?: string;
}

/**
 * What a thermostat last reported. What it did not report is left out. With Nest
 * Temperature Sensors, the temperature is from the one that is active.
 *
 * @public
 */
export interface NestState extends ThermostatState {
  /** Whether it is online. If not, the rest can be old. */
  reachable: boolean;
}

/**
 * Something that is different from what was known:
 *
 * - `state`: the state of these thermostats
 * - `devices`: a thermostat was added, removed, renamed or moved
 *
 * @public
 */
export type NestEvent =
  | { type: 'state'; deviceIds: string[] }
  | { type: 'devices' };

/**
 * What is known of a thermostat, and since when.
 *
 * @public
 */
export interface NestKnownState {
  deviceId: string;
  state: NestState;
  /**
   * When `state` was last known to be right, as an ISO 8601 time. This goes on
   * while nothing changes, and stops while the thermostat is offline. It is left
   * out if the thermostat was offline ever since the backend started.
   */
  observedAt?: string;
}

/**
 * The Nest thermostats of the Google account in config. What is known of them
 * is shared by every plugin in the backend, to stay within Google's limits.
 *
 * Methods throw a `ServiceUnavailableError` when Google can't be used, a
 * `NestRateLimitError` when there were too many requests, and a
 * `NotFoundError` for a thermostat that does not exist.
 *
 * @public
 */
export interface NestService {
  /** Whether an account is set in config. Without it, there are no devices. */
  isConfigured(): boolean;

  listDevices(): Promise<NestThermostat[]>;

  getState(deviceId: string): Promise<NestState>;

  /**
   * The states of all thermostats as they are known now, for a plugin that
   * follows them all the time. Unlike `getState`, this does not ask Google just
   * because what is known is old. It only does if nothing is known yet, the last
   * reading failed, or it was over an hour ago.
   */
  getKnownStates(): Promise<NestKnownState[]>;

  /**
   * Changes a thermostat, and gives its new state. Throws an `InputError` if it
   * cannot do what is asked or a temperature is outside `nest.limits`, and a
   * `NestCommandError` if Google refuses.
   *
   * A change that is still waiting is merged with a later one for the same
   * thermostat.
   */
  setState(deviceId: string, change: ThermostatChange): Promise<NestState>;

  /**
   * Calls `listener` when something is different, also when that was done
   * elsewhere. Without `nest.events`, that is only noticed when a plugin asks
   * for something. Returns a function to stop.
   */
  subscribe(listener: (event: NestEvent) => void): () => void;
}
