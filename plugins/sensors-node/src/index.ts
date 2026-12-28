/**
 * The contract for backend modules that add sensors to the sensors plugin.
 *
 * @packageDocumentation
 */
export { createSensorEntity } from './createSensorEntity';
export type { SensorEntityOptions } from './createSensorEntity';
export { sensorsExtensionPoint } from './extensionPoint';
export type { SensorsExtensionPoint } from './extensionPoint';
export type { SensorProvider, SensorStates } from './types';
