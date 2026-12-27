/**
 * Common types, permissions and color conversion for the Govee plugin.
 *
 * @packageDocumentation
 */
export { goveeRgbToHex, hexToGoveeRgb } from './color';
export { GOVEE_PLUGIN_ID } from './constants';
export {
  getGoveeDeviceId,
  GOVEE_DEVICE_ID_ANNOTATION,
  GOVEE_LIGHT_TYPE,
  GOVEE_MODEL_ANNOTATION,
  isGoveeLight,
} from './entity';
export {
  goveePermissions,
  goveeStateControlPermission,
  goveeStateReadPermission,
} from './permissions';
export type {
  GoveeCapabilities,
  GoveeEvent,
  GoveeLight,
  GoveeState,
  GoveeStateChange,
} from './types';
