import { Text } from '@backstage/ui';
import { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import { formatTime } from '../format';

/** Whether a device is online, or else when it last was. */
export function OnlineStatus({ device }: { device: RingDevice }) {
  if (device.online) {
    return <Text color="success">Online</Text>;
  }
  return (
    <Text color="danger">
      Offline
      {device.lastSeenAt && `, last seen ${formatTime(device.lastSeenAt)}`}
    </Text>
  );
}
