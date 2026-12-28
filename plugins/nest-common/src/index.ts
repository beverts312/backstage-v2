/**
 * Common types, validation and temperature units for the Nest plugin.
 *
 * @packageDocumentation
 */
export { normalizeNestStateChange } from './stateChange';
export type {
  NestEvent,
  NestMode,
  NestState,
  NestStateChange,
  NestTemperatureScale,
  NestThermostat,
} from './types';
export { toCelsius, toDisplayTemperature } from './units';
