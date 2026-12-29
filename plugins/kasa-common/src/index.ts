/**
 * Common types, validation and entity helpers for the Kasa plugin.
 *
 * @packageDocumentation
 */
export { KASA_PLUGIN_ID } from './constants';
export {
  getKasaDeviceId,
  isKasaDevice,
  KASA_DEVICE_ID_ANNOTATION,
  KASA_ENTITY_TYPES,
  KASA_MODEL_ANNOTATION,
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
  KasaState,
  KasaStateChange,
} from './types';
