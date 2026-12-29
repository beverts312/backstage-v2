import { HumanDuration } from '@backstage/types';
import { SensorState } from '@beverts312/backstage-plugin-sensors-common';

/** The state of sensors, by the provider's own ID of each. @public */
export type SensorStates = ReadonlyMap<string, SensorState>;

/**
 * Reads the sensors of one vendor.
 *
 * @public
 */
export interface SensorProvider {
  /**
   * The first part of the `sensors.beverts312.io/id` annotation, such as
   * `protect`. Up to 24 lowercase letters, digits and dashes, and unique among
   * the installed providers.
   */
  id: string;

  /**
   * How often `getStates` may be called without going over the vendor's limits,
   * however many people are looking. From 1 second to 1
   * day, and every minute by default.
   */
  pollInterval?: HumanDuration;

  /**
   * The latest state of all sensors. One that isn't in it no longer exists.
   *
   * It is called when the backend starts, and then once every `pollInterval`,
   * also for a provider with `subscribe`: pushes get lost, and readings that
   * stay the same have to be confirmed, or they become stale. It may give what
   * is known already instead of asking the vendor, with the `observedAt` of
   * when that was last right. Throw if the vendor can't be reached.
   */
  getStates(): Promise<SensorStates>;

  /**
   * For vendors that push. Call `onChange` with the whole state of each sensor
   * that changed, not only with what changed of it. The backend then doesn't
   * have to ask for it, which would use up the vendor's limit.
   *
   * Reconnecting is up to the provider. Returns a function that stops it.
   */
  subscribe?(onChange: (changed: SensorStates) => void): () => void;
}
