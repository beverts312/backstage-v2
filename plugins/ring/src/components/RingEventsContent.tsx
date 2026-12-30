import { useEntity } from '@backstage/plugin-catalog-react';
import { getRingDeviceId } from '@beverts312/backstage-plugin-ring-common';
import { EventsList } from './EventsList';

/** Entity page tab with the events of a doorbell or camera. */
export function RingEventsContent() {
  const { entity } = useEntity();
  const deviceId = getRingDeviceId(entity);
  return deviceId ? <EventsList key={deviceId} deviceId={deviceId} /> : null;
}
