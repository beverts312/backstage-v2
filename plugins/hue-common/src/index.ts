/**
 * Common types, permissions, validation and color conversion for the Philips Hue plugin.
 *
 * The API client is generated from the OpenAPI spec in
 * `@beverts312/backstage-plugin-hue-backend`; run `yarn generate` in that
 * package after changing it.
 *
 * @packageDocumentation
 */
export { HUE_PLUGIN_ID, HUE_SIGNALS_CHANNEL } from './constants';
export { hexToXy, xyToHex, kelvinToMirek, mirekToKelvin } from './color';
export type { HueGamut, HueXy } from './color';
export {
  getHueTarget,
  HUE_BRIDGE_ANNOTATION,
  HUE_RESOURCE_ID_ANNOTATION,
  isHueControllable,
} from './entity';
export {
  huePermissions,
  hueStateControlPermission,
  hueStateReadPermission,
} from './permissions';
export { normalizeHueStateChange } from './stateChange';
export type {
  HueCapabilities,
  HueEvent,
  HueResource,
  HueResourceType,
  HueState,
  HueStateChange,
  HueTargetRef,
} from './types';
export { DefaultApiClient } from './schema/openapi';
export type {
  HueBridgeInfo,
  HueResourceList,
  HueResourceWithState,
} from './schema/openapi';
