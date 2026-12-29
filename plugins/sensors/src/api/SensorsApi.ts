import { CompoundEntityRef } from '@backstage/catalog-model';
import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  SensorResponse,
  SensorsByRefsResponse,
} from '@beverts312/backstage-plugin-sensors-common';

/**
 * Gets what sensors measure.
 *
 * @public
 */
export interface SensorsApi {
  /**
   * The state of the sensor that an entity stands for. Needs
   * `sensors.reading.read`.
   */
  getSensor(entityRef: CompoundEntityRef): Promise<SensorResponse>;

  /**
   * The same for several entities, in the same order. One without a state has a
   * problem that says why. Needs `sensors.reading.read`.
   */
  getSensors(entityRefs: string[]): Promise<SensorsByRefsResponse>;
}

/**
 * The API reference for {@link SensorsApi}.
 *
 * @public
 */
export const sensorsApiRef = createApiRef<SensorsApi>({
  id: 'plugin.sensors.api',
});
