import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { getItemDeviceId } from '../planItem';
import { NestControls } from './NestControls';

/** The readings and controls of a thermostat, in its overlay on a floor plan. */
export function NestItemControls({ item }: ItemControlsProps) {
  const deviceId = getItemDeviceId(item);
  return deviceId ? <NestControls deviceId={deviceId} /> : null;
}
