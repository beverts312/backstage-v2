import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  UbiquitiDeviceList,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/**
 * Reads Ubiquiti UniFi sites live.
 *
 * @public
 */
export interface UbiquitiApi {
  /**
   * The routers, switches and access points of a site, with their status now.
   * Needs `ubiquiti.device.read`.
   */
  listDevices(site: UbiquitiSiteRef): Promise<UbiquitiDeviceList>;
}

/**
 * The API reference for {@link UbiquitiApi}.
 *
 * @public
 */
export const ubiquitiApiRef = createApiRef<UbiquitiApi>({
  id: 'plugin.ubiquiti.api',
});
