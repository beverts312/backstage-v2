/** Everything that a sensor can measure, in the order to show it. @public */
export const MEASURES = [
  'temperature',
  'humidity',
  'light',
  'motion',
  'contact',
  'leak',
] as const;

/** @public */
export type Measure = (typeof MEASURES)[number];

/** A measure whose value is an amount. @public */
export type NumericMeasure = Exclude<Measure, 'motion' | 'contact' | 'leak'>;

/** The latest value of something that is measured as an amount. @public */
export interface NumericReading {
  /** In °C, percent of relative humidity, or lux. */
  value: number;
  /**
   * When this was last known to be right, as an ISO 8601 time: when it was
   * measured, or later confirmed.
   */
  observedAt: string;
}

/** Whether there is motion. @public */
export interface MotionReading {
  /**
   * Whether there is motion now. If all that is known is when there was some,
   * this is `false` and `lastDetectedAt` says when.
   */
  detected: boolean;
  /** When there last was motion, as an ISO 8601 time. */
  lastDetectedAt?: string;
  /** When this was last known to be right, as an ISO 8601 time. */
  observedAt: string;
}

/** Whether something such as a door, a window or a gate is open. @public */
export interface ContactReading {
  open: boolean;
  /** When it was last opened or closed, as an ISO 8601 time. */
  lastChangedAt?: string;
  /** When this was last known to be right, as an ISO 8601 time. */
  observedAt: string;
}

/** Whether there is water where there shouldn't be. @public */
export interface LeakReading {
  /**
   * Whether there is a leak now. If that isn't known, leave out the reading: a
   * `false` says that it is dry.
   */
  detected: boolean;
  /** When there last was a leak, as an ISO 8601 time. */
  lastDetectedAt?: string;
  /** When this was last known to be right, as an ISO 8601 time. */
  observedAt: string;
}

/**
 * The latest reading of each measure. One without a value yet is left out. Each
 * has its own time, as sensors on batteries report them separately.
 *
 * @public
 */
export interface SensorReadings {
  temperature?: NumericReading;
  humidity?: NumericReading;
  light?: NumericReading;
  motion?: MotionReading;
  contact?: ContactReading;
  leak?: LeakReading;
}
