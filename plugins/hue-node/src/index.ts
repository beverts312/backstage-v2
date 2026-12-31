/**
 * Node library for backend plugins that use Philips Hue lights.
 *
 * @packageDocumentation
 */
export { hueServiceRef } from './serviceRef';
export { createHueService } from './createHueService';
export { HueCommandError } from './errors';
export { HUE_PROVIDER_ID, parseHueDeviceId, toHueDevice } from './toDevice';
export type {
  HueBridgeStatus,
  HueCapabilities,
  HueEvent,
  HueResource,
  HueResourceType,
  HueService,
  HueState,
  HueStateChange,
  HueTargetRef,
} from './types';
