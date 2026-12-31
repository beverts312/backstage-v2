import { SensorReadings } from '@beverts312/backstage-plugin-smart-home-common';

export { MEASURES } from '@beverts312/backstage-plugin-smart-home-common';
export type {
  ContactReading,
  LeakReading,
  Measure,
  MotionReading,
  NumericMeasure,
  NumericReading,
  SensorReadings,
} from '@beverts312/backstage-plugin-smart-home-common';

/** The latest that is known of a sensor. @public */
export interface SensorState {
  /**
   * Whether the vendor can reach it now. If not, its readings are the last.
   * `true` if the vendor doesn't say, as it doesn't for Nest cameras.
   */
  reachable: boolean;
  readings: SensorReadings;
}

/**
 * What the API would now say something else about: the state of these sensors, by
 * their `sensors.beverts312.io/id` annotation. There is none for a reading that
 * was only confirmed, so a page that stays open also has to ask now and then, or
 * its readings become stale.
 *
 * @public
 */
export interface SensorsEvent {
  type: 'state';
  sensorIds: string[];
}
