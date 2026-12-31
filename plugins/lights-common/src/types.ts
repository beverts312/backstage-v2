import {
  LightCapabilities,
  LightState,
} from '@beverts312/backstage-plugin-smart-home-common';

/**
 * A light, or a group of lights, and its state now. Both are missing if there
 * is nothing to control.
 *
 * @public
 */
export interface LightWithState {
  capabilities?: LightCapabilities;
  state?: LightState;
}
