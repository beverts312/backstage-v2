import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  DeviceCapability,
  DeviceChange,
  DeviceItem,
  DeviceProviderInfo,
  LiveRequest,
  LiveVideo,
  SnapshotResult,
} from '@beverts312/backstage-plugin-smart-home-common';

/**
 * Sees and controls smart home devices, by the refs of their `Device` entities. What the
 * user may not see is left out.
 *
 * @public
 */
export interface SmartHomeApi {
  /**
   * Fails if there is no state. With the `spec.provider` of the entity, devices of the same
   * provider that are asked for at about the same time can be in one request, for pages
   * with many. A slow provider then only holds up its own devices.
   */
  getDevice(
    entityRef: string,
    options?: { provider?: string },
  ): Promise<DeviceItem>;

  /**
   * In the same order. One without a state has a problem that says why.
   *
   * With `capabilities`, only these are given, and vendors aren't asked for the rest, such
   * as for pages with only readings. A device with none of them has no problem either.
   */
  getDevices(
    entityRefs: string[],
    options?: { capabilities?: DeviceCapability[] },
  ): Promise<DeviceItem[]>;

  /** Gives the device with its new state. */
  changeDevice(entityRef: string, change: DeviceChange): Promise<DeviceItem>;

  /** The vendors that are installed, and whether each works. */
  listProviders(): Promise<DeviceProviderInfo[]>;

  /**
   * The last image of a camera, if there is one. **Each call is in the audit log**, so
   * only make it when someone asks.
   */
  getSnapshot(entityRef: string): Promise<SnapshotResult>;

  /** Starts live video. **This is in the audit log.** */
  startLive(entityRef: string, request: LiveRequest): Promise<LiveVideo>;

  endLive(id: string): Promise<void>;
}

/**
 * The API reference for {@link SmartHomeApi}.
 *
 * @public
 */
export const smartHomeApiRef = createApiRef<SmartHomeApi>({
  id: 'plugin.smart-home.api',
});
