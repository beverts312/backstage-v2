import { parseEntityRef } from '@backstage/catalog-model';
import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import { DEVICE_KIND } from '@beverts312/backstage-plugin-smart-home-common';

/** Whether something on a floor plan is a device that is in the catalog. */
export const isDeviceItem = ({ isMissing, ref }: PlanLayerItem): boolean =>
  !isMissing &&
  parseEntityRef(ref).kind.toLocaleLowerCase('en-US') ===
    DEVICE_KIND.toLocaleLowerCase('en-US');
