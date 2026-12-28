/** @public */
export type NestMode = 'heat' | 'cool' | 'heat-cool' | 'off';

/** The unit that a thermostat shows. Values here are always in Celsius. @public */
export type NestTemperatureScale = 'celsius' | 'fahrenheit';

/** What temperatures can be set to, by the config. @public */
export interface NestTemperatureLimits {
  minCelsius: number;
  maxCelsius: number;
}

/**
 * A thermostat. This says what it is, not how warm it is.
 *
 * @public
 */
export interface NestThermostat {
  type: 'thermostat';
  /** Google's ID. It is long, and upper and lower case matter. */
  deviceId: string;
  /** The name given in the app, or else the room. */
  name: string;
  /** The room it is in, by its name in the app. */
  room?: string;
  scale: NestTemperatureScale;
  /** The modes that can be set. */
  modes: NestMode[];
  /** Whether eco can be turned on. */
  eco: boolean;
  limits: NestTemperatureLimits;
}

/**
 * What a thermostat last reported. What it did not report is left out.
 *
 * @public
 */
export interface NestState {
  /** Whether it is online. If not, the rest can be old. */
  reachable: boolean;
  /**
   * The temperature it measures. With Nest Temperature Sensors, this is from
   * the one that is active.
   */
  temperatureCelsius?: number;
  humidityPercent?: number;
  mode?: NestMode;
  eco?: boolean;
  /** What the system is doing now. */
  hvac?: 'heating' | 'cooling' | 'off';
  /** It heats below this. In eco, this is the eco temperature. */
  heatCelsius?: number;
  /** It cools above this. In eco, this is the eco temperature. */
  coolCelsius?: number;
}

/**
 * A change to make to a thermostat. Temperatures can only be set in a mode
 * that uses them, and not in eco. A change can also set the mode, or turn eco
 * off, to make that so.
 *
 * @public
 */
export interface NestStateChange {
  mode?: NestMode;
  eco?: boolean;
  heatCelsius?: number;
  coolCelsius?: number;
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
