/**
 * Common types, permissions and color conversion for the Govee plugin.
 *
 * @packageDocumentation
 */
export { goveeRgbToHex, hexToGoveeRgb } from './color';
export { GOVEE_PLUGIN_ID } from './constants';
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
