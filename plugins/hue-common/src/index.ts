/**
 * Common types, validation and color conversion for the Philips Hue plugin.
 *
 * @packageDocumentation
 */
export { hexToXy, xyToHex, kelvinToMirek, mirekToKelvin } from './color';
export type { HueGamut, HueXy } from './color';
export { normalizeHueStateChange } from './stateChange';
export type {
  HueCapabilities,
  HueResource,
  HueResourceType,
  HueState,
  HueStateChange,
  HueTargetRef,
} from './types';
