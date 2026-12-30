/**
 * Common types, permissions and color conversion for the Govee plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-govee-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export { goveeRgbToHex, hexToGoveeRgb } from './color';
export { GOVEE_PLUGIN_ID, GOVEE_SIGNALS_CHANNEL } from './constants';
export {
  getGoveeBluetoothMac,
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
export { DefaultApiClient } from './schema/openapi';
export type { GoveeLightList, GoveeLightWithState } from './schema/openapi';
