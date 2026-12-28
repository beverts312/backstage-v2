/**
 * Common types, permissions, validation and temperature units for the Nest plugin.
 *
 * @packageDocumentation
 */
export { NEST_PLUGIN_ID } from './constants';
export {
  nestPermissions,
  nestStateControlPermission,
  nestStateReadPermission,
} from './permissions';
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
