import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { SENSOR_ID_ANNOTATION } from '@beverts312/backstage-plugin-sensors-common';

export const sensorIdOf = (item: PlanLayerItem) =>
  item.annotations?.[SENSOR_ID_ANNOTATION];

/** Whether something on a floor plan has a sensor. */
export const isSensorItem = (item: PlanLayerItem) =>
  sensorIdOf(item) !== undefined;
