import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { getItemDeviceId } from '../planItem';
import { GoveeControls } from './GoveeControls';

/** The controls of a light, in its overlay on a floor plan. */
export function GoveeItemControls({ item }: ItemControlsProps) {
  const deviceId = getItemDeviceId(item);
  return deviceId ? <GoveeControls deviceId={deviceId} /> : null;
}
