import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  KasaDevice,
  KasaDeviceList,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';

/**
 * Sees and controls Kasa devices.
 *
 * @public
 */
export interface KasaApi {
  /** Needs `kasa.state.read`. */
  listDevices(): Promise<KasaDeviceList>;

  /** Needs `kasa.state.read`. */
  getDevice(entityRef: string): Promise<KasaDevice>;

  /** Gives the new state. Needs `kasa.state.control`. */
  changeState(entityRef: string, change: KasaStateChange): Promise<KasaDevice>;
}

/**
 * The API reference for {@link KasaApi}.
 *
 * @public
 */
export const kasaApiRef = createApiRef<KasaApi>({ id: 'plugin.kasa.api' });
