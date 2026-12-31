/**
 * Light state, changes and validation, shared by plugins that control lights.
 * All but `LightWithState` is from the smart home plugin, which replaces this.
 *
 * @packageDocumentation
 */
export {
  applyLightStateChange,
  mergeLightStateChanges,
  normalizeLightStateChange,
} from '@beverts312/backstage-plugin-smart-home-common';
export type {
  LightCapabilities,
  LightState,
  LightStateChange,
} from '@beverts312/backstage-plugin-smart-home-common';
export type { LightWithState } from './types';
