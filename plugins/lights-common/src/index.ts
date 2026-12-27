/**
 * Light state, changes and validation, shared by plugins that control lights.
 *
 * @packageDocumentation
 */
export {
  applyLightStateChange,
  mergeLightStateChanges,
  normalizeLightStateChange,
} from './stateChange';
export type {
  LightCapabilities,
  LightState,
  LightStateChange,
  LightWithState,
} from './types';
