/**
 * Node library for backend plugins that use Govee lights.
 *
 * @packageDocumentation
 */
export { goveeServiceRef } from './serviceRef';
export { createGoveeService } from './createGoveeService';
export { GoveeCommandError, GoveeRateLimitError } from './errors';
export { getGoveeBluetoothMac } from './bluetoothMac';
export { GOVEE_PROVIDER_ID, toGoveeDevice } from './toDevice';
export type {
  GoveeCapabilities,
  GoveeEvent,
  GoveeLight,
  GoveeService,
  GoveeState,
  GoveeStateChange,
} from './types';
