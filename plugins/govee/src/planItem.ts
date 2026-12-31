import {
  GOVEE_DEVICE_ID_ANNOTATION,
  GOVEE_LIGHT_TYPE,
} from '@beverts312/backstage-plugin-govee-common';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';

/** The device ID of something on a floor plan, if it is a Govee light. */
export const getItemDeviceId = (item: PlanLayerItem): string | undefined =>
  item.type === GOVEE_LIGHT_TYPE
    ? item.annotations?.[GOVEE_DEVICE_ID_ANNOTATION] || undefined
    : undefined;
