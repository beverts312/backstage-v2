import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  HueResourceList,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';

/**
 * Sees and controls Philips Hue lights, rooms and zones.
 *
 * @public
 */
export interface HueApi {
  /**
   * The bridges, and everything on those that are connected. Needs
   * `hue.state.read`.
   */
  listResources(): Promise<HueResourceList>;

  /** Needs `hue.state.read`. */
  getResource(target: HueTargetRef): Promise<HueResourceWithState>;

  /** Gives the new state. Needs `hue.state.control`. */
  changeState(
    target: HueTargetRef,
    change: HueStateChange,
  ): Promise<HueResourceWithState>;
}

/**
 * The API reference for {@link HueApi}.
 *
 * @public
 */
export const hueApiRef = createApiRef<HueApi>({ id: 'plugin.hue.api' });
