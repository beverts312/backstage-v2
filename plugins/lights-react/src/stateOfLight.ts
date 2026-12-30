import { LightState } from '@beverts312/backstage-plugin-lights-common';
import { DeviceState } from './DevicesBlueprint';

/** The state of a light for the devices page. @public */
export function stateOfLight(state?: LightState): DeviceState | undefined {
  if (!state) {
    return undefined;
  }
  if (!state.reachable) {
    return 'offline';
  }
  return state.on ? 'on' : 'off';
}
