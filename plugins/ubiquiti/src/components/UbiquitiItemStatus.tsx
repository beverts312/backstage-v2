import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { getItemDevice } from '../planItem';
import { DeviceStatus } from './DeviceCard';

/** The live status of a device, in its overlay on a floor plan. */
export function UbiquitiItemStatus({ item }: ItemControlsProps) {
  const device = getItemDevice(item);
  return device ? <DeviceStatus {...device} /> : null;
}
