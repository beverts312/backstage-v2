/**
 * Live readings of sensors in Backstage.
 *
 * @packageDocumentation
 */

export { sensorsPlugin as default } from './plugin';
export { sensorsApiRef, SensorsClient } from './api';
export type { SensorsApi } from './api';
export { SensorReadingsCard } from './components';
