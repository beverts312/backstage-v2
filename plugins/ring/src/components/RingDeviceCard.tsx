import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  getRingDeviceId,
  isRingDevice,
  ringMediaReadPermission,
} from '@beverts312/backstage-plugin-ring-common';
import { useCallback, useState } from 'react';
import { ringApiRef } from '../api';
import { DEVICE_TYPES, describeEvent, formatTime } from '../format';
import { useRingData } from '../useRingData';
import { LiveDialog } from './LiveDialog';
import { OnlineStatus } from './OnlineStatus';
import { RingError } from './RingError';
import { Snapshot } from './Snapshot';

/** The status and last event of a device, and what it sees. */
export function Device(props: {
  deviceId: string;
  /** Whether to get a snapshot without being asked for one. */
  showsSnapshot?: boolean;
}) {
  const { deviceId, showsSnapshot = false } = props;
  const api = useApi(ringApiRef);
  const { allowed: canSeeMedia } = usePermission({
    permission: ringMediaReadPermission,
  });
  /** How often a snapshot was asked for. */
  const [snapshots, setSnapshots] = useState(showsSnapshot ? 1 : 0);
  const [isWatching, setIsWatching] = useState(false);
  const load = useCallback(async () => {
    const [devices, events] = await Promise.all([
      api.listDevices(),
      api.listEvents({ deviceId }),
    ]);
    return {
      device: devices.find(device => device.deviceId === deviceId),
      last: events.items.at(0),
    };
  }, [api, deviceId]);
  const { value, error } = useRingData(load);

  if (!value?.device) {
    return error || value ? (
      <RingError
        error={error ?? new Error('The Ring account does not have it.')}
        title="Could not get this device"
      />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={60} />
      </div>
    );
  }
  const { device, last } = value;
  return (
    <Flex direction="column" gap="3">
      <OnlineStatus device={device} />
      <Text>
        {last
          ? `${describeEvent(last)}, ${formatTime(last.start)}`
          : 'Nothing was recorded since the account was linked.'}
      </Text>
      {error && <RingError error={error} title="Could not update this" />}
      {canSeeMedia && snapshots > 0 && (
        <Snapshot key={snapshots} deviceId={deviceId} />
      )}
      {canSeeMedia && (
        <Flex gap="2" style={{ flexWrap: 'wrap' }}>
          <Button variant="secondary" onPress={() => setIsWatching(true)}>
            Watch live
          </Button>
          <Button
            variant="secondary"
            onPress={() => setSnapshots(snapshots + 1)}
          >
            {snapshots ? 'Look for a newer snapshot' : 'Show last snapshot'}
          </Button>
        </Flex>
      )}
      {isWatching && (
        <LiveDialog device={device} onClose={() => setIsWatching(false)} />
      )}
    </Flex>
  );
}

/** Entity page card with the status and last event of a doorbell or camera. */
export function RingDeviceCard() {
  const { entity } = useEntity();
  const deviceId = getRingDeviceId(entity);
  if (!deviceId || !isRingDevice(entity)) {
    return null;
  }
  const isDoorbell = entity.spec?.type === 'ring-doorbell';
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {DEVICE_TYPES[isDoorbell ? 'doorbell' : 'camera']}
        </Text>
      </CardHeader>
      <CardBody>
        <Device key={deviceId} deviceId={deviceId} />
      </CardBody>
    </Card>
  );
}
