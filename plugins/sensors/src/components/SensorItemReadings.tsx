import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { SENSOR_ID_ANNOTATION } from '@beverts312/backstage-plugin-sensors-common';
import { SensorContent } from './SensorReadingsCard';

/** What a sensor measures now, in its overlay on a floor plan. */
export function SensorItemReadings({ item }: ItemControlsProps) {
  const id = item.annotations?.[SENSOR_ID_ANNOTATION];
  return id === undefined ? null : (
    <SensorContent entityRef={item.ref} id={id} />
  );
}
