import {
  NestEvent,
  NestState,
  NestStateChange,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';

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
   * Changes a thermostat, and gives its new state. Throws an `InputError` if it
   * cannot do what is asked or a temperature is outside `nest.limits`, and a
   * `NestCommandError` if Google refuses.
   *
   * A change that is still waiting is merged with a later one for the same
   * thermostat.
   */
  setState(deviceId: string, change: NestStateChange): Promise<NestState>;

  /**
   * Calls `listener` when something is different, also when that was done
   * elsewhere. Without `nest.events`, that is only noticed when a plugin asks
   * for something. Returns a function to stop.
   */
  subscribe(listener: (event: NestEvent) => void): () => void;
}
