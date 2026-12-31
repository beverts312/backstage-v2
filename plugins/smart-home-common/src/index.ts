/**
 * The `Device` kind, and the state, changes and permissions of smart home
 * devices, whoever makes them.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-smart-home-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export * from './camera';
export * from './constants';
export * from './device';
export * from './entity';
export * from './events';
export * from './format';
export * from './light';
export * from './lightChange';
export * from './permissions';
export * from './sensor';
export * from './summary';
export * from './switch';
export * from './thermostat';
export { DefaultApiClient } from './schema/openapi';
export type {
  DeviceItem,
  DeviceProblem,
  DeviceProviderInfo,
  DevicesByRefsRequest,
  DevicesByRefsResponse,
  LiveRequest,
  LiveVideo,
  ProviderList,
  SnapshotResult,
} from './schema/openapi';
