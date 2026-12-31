import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import {
  RING_DEVICE_ID_ANNOTATION,
  RING_ENTITY_TYPES,
} from '@beverts312/backstage-plugin-ring-common';

/** The device ID of something on a floor plan, if it is a Ring doorbell or camera. */
export const getItemDeviceId = (item: PlanLayerItem): string | undefined =>
  Object.values<unknown>(RING_ENTITY_TYPES).includes(item.type)
    ? item.annotations?.[RING_DEVICE_ID_ANNOTATION] || undefined
    : undefined;
