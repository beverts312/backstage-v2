/**
 * Common types, permissions, validation and temperature units for the Nest plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-nest-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export { NEST_PLUGIN_ID, NEST_SIGNALS_CHANNEL } from './constants';
export {
  getNestDeviceId,
  isNestThermostat,
  NEST_DEVICE_ID_ANNOTATION,
  NEST_THERMOSTAT_TYPE,
} from './entity';
export {
  nestPermissions,
  nestStateControlPermission,
  nestStateReadPermission,
} from './permissions';
export {
  applyNestStateChange,
  mergeNestStateChanges,
  normalizeNestStateChange,
} from './stateChange';
export type {
  NestEvent,
  NestTemperatureLimits,
  NestMode,
  NestState,
  NestStateChange,
  NestTemperatureScale,
  NestThermostat,
} from './types';
export { toCelsius, toDisplayTemperature } from './units';
export { DefaultApiClient } from './schema/openapi';
export type {
  NestThermostatList,
  NestThermostatWithState,
} from './schema/openapi';
