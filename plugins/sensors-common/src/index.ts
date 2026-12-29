/**
 * Types, entity helpers, the permission and room summaries for the sensors
 * plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-sensors-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export * from './constants';
export * from './entity';
export * from './format';
export * from './permissions';
export * from './summary';
export * from './types';
export { DefaultApiClient } from './schema/openapi';
export type {
  SensorItem,
  SensorProblem,
  SensorResponse,
  SensorsByRefsRequest,
  SensorsByRefsResponse,
} from './schema/openapi';
