/** A sensor of a `FakeSensorProvider`, with what it measures at first. @public */
export interface FakeSensor {
  /** In °C. */
  temperature?: number;
  /** In percent. */
  humidity?: number;
  /** In lux. */
  light?: number;
  motion?: boolean;
  /** Whether it is open. */
  contact?: boolean;
  leak?: boolean;
  /** `true` by default. */
  reachable?: boolean;
  /**
   * How old its readings are when the fake starts. They get older from there. By
   * default they are always new, as those of a sensor that keeps confirming them.
   */
  ageMs?: number;
}

/** The IDs of the sensors that a `FakeSensorProvider` has by default. @public */
export const FAKE_SENSOR = {
  /** Temperature, humidity, light and motion. */
  all: 'all',
  /** Only temperature and humidity. */
  climate: 'climate',
  /** Only motion. */
  motion: 'motion',
  /** Only whether a door is open. */
  contact: 'contact',
  /** Only water leaks. */
  leak: 'leak',
  /** Lost its connection 20 minutes ago. */
  unreachable: 'unreachable',
  /** Has a connection, but has measured nothing for three days. */
  stale: 'stale',
} as const;

/** The sensors that a `FakeSensorProvider` has by default. @public */
export const FAKE_SENSORS: Record<string, FakeSensor> = {
  [FAKE_SENSOR.all]: {
    temperature: 21,
    humidity: 45,
    light: 320,
    motion: false,
  },
  [FAKE_SENSOR.climate]: { temperature: 23.5, humidity: 41 },
  [FAKE_SENSOR.motion]: { motion: false },
  [FAKE_SENSOR.contact]: { contact: false },
  [FAKE_SENSOR.leak]: { leak: false },
  [FAKE_SENSOR.unreachable]: {
    temperature: 18.5,
    humidity: 52,
    reachable: false,
    ageMs: 20 * 60_000,
  },
  [FAKE_SENSOR.stale]: {
    temperature: 26,
    humidity: 30,
    ageMs: 3 * 24 * 60 * 60_000,
  },
};
