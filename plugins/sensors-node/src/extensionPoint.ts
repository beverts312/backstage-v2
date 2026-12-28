import { createExtensionPoint } from '@backstage/backend-plugin-api';
import { SensorProvider } from './types';

/** @public */
export interface SensorsExtensionPoint {
  /** Adds the sensors of a vendor. */
  addProvider(provider: SensorProvider): void;
}

/**
 * Where modules of the sensors plugin add their provider.
 *
 * @public
 */
export const sensorsExtensionPoint =
  createExtensionPoint<SensorsExtensionPoint>({ id: 'sensors.providers' });
