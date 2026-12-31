import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { getItemDeviceId } from '../planItem';
import { Device } from './RingDeviceCard';

/**
 * The status, last snapshot and live video of a doorbell or camera, in its overlay on
 * a floor plan. Opening it asks for the snapshot, which **is in the audit log**.
 */
export function RingItemControls({ item }: ItemControlsProps) {
  const deviceId = getItemDeviceId(item);
  return deviceId ? <Device deviceId={deviceId} showsSnapshot /> : null;
}
