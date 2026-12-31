import { KASA_DEVICE_ANNOTATION } from '@beverts312/backstage-plugin-kasa-common';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';

/** Whether something on a floor plan is a Kasa device. */
export const isKasaItem = (item: PlanLayerItem): boolean =>
  item.annotations?.[KASA_DEVICE_ANNOTATION] === 'true';
