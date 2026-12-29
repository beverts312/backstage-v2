/**
 * Common types, validation and entity helpers for the Kasa plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-kasa-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export { KASA_PLUGIN_ID, KASA_SIGNALS_CHANNEL } from './constants';
export {
  isKasaDevice,
  KASA_DEVICE_ANNOTATION,
  KASA_PROTECTED_ANNOTATION,
} from './entity';
export {
  kasaPermissions,
  kasaStateControlPermission,
  kasaStateReadPermission,
} from './permissions';
export { normalizeKasaStateChange } from './stateChange';
export type {
  KasaDevice,
  KasaDeviceType,
  KasaEvent,
  KasaOutlet,
  KasaStateChange,
} from './types';
export { DefaultApiClient } from './schema/openapi';
export type { KasaDeviceList } from './schema/openapi';
