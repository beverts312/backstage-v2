import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  GoveeLightList,
  GoveeLightWithState,
  GoveeStateChange,
} from '@beverts312/backstage-plugin-govee-common';

/**
 * Sees and controls Govee lights.
 *
 * @public
 */
export interface GoveeApi {
  /**
   * All lights. One has no state if Govee did not give it. Needs
   * `govee.state.read`.
   */
  listLights(): Promise<GoveeLightList>;

  /** Needs `govee.state.read`. */
  getLight(deviceId: string): Promise<GoveeLightWithState>;

  /** Gives the new state. Needs `govee.state.control`. */
  changeState(
    deviceId: string,
    change: GoveeStateChange,
  ): Promise<GoveeLightWithState>;
}

/**
 * The API reference for {@link GoveeApi}.
 *
 * @public
 */
export const goveeApiRef = createApiRef<GoveeApi>({ id: 'plugin.govee.api' });
