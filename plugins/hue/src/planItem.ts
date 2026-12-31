import {
  HUE_BRIDGE_ANNOTATION,
  HUE_RESOURCE_ID_ANNOTATION,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';

/** The light, room or zone that something on a floor plan is, if it is one. */
export function getItemTarget(item: PlanLayerItem): HueTargetRef | undefined {
  const bridge = item.annotations?.[HUE_BRIDGE_ANNOTATION];
  const resourceId = item.annotations?.[HUE_RESOURCE_ID_ANNOTATION];
  return bridge &&
    resourceId &&
    ['hue-light', 'hue-room', 'hue-zone'].includes(item.type ?? '')
    ? { bridge, resourceId }
    : undefined;
}
