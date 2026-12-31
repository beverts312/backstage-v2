/**
 * Node library for backend plugins that use Nest thermostats.
 *
 * @packageDocumentation
 */
export { nestServiceRef } from './serviceRef';
export { createNestService } from './createNestService';
export { NestCommandError, NestRateLimitError } from './errors';
export { NEST_PROVIDER_ID, toNestDevice } from './toDevice';
export type {
  NestEvent,
  NestKnownState,
  NestService,
  NestState,
  NestThermostat,
} from './types';
