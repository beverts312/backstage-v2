/**
 * Common types, validation and entity helpers for the Kasa plugin.
 *
 * @packageDocumentation
 */
export { KASA_PLUGIN_ID } from './constants';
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
