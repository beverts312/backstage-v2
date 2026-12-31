import {
  NEST_DEVICE_ID_ANNOTATION,
  NEST_THERMOSTAT_TYPE,
} from '@beverts312/backstage-plugin-nest-common';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';

/** The device ID of something on a floor plan, if it is a Nest thermostat. */
export const getItemDeviceId = (item: PlanLayerItem): string | undefined =>
  item.type === NEST_THERMOSTAT_TYPE
    ? item.annotations?.[NEST_DEVICE_ID_ANNOTATION] || undefined
    : undefined;
