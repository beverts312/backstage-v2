import { createExtensionPoint } from '@backstage/backend-plugin-api';
import { DeviceProvider } from './types';

/** @public */
export interface SmartHomeExtensionPoint {
  /** Adds the devices of a vendor. */
  addProvider(provider: DeviceProvider): void;
}

/**
 * Where modules of the smart home plugin add their provider.
 *
 * @public
 */
export const smartHomeExtensionPoint =
  createExtensionPoint<SmartHomeExtensionPoint>({ id: 'smart-home.providers' });
