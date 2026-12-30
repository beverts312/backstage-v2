import { useApi } from '@backstage/frontend-plugin-api';
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  RingHistoryEvent,
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';
import { useEffect, useState } from 'react';
import { ringApiRef } from '../api';
import { describeEvent, formatTime, snapshotTimeOf } from '../format';
import { RingError } from './RingError';

/**
 * Gets an image and shows it. **Each time is in the audit log**, so only render it when
 * someone asks for one.
 */
export function Snapshot(props: {
  deviceId: string;
  /** Without it, the last one. */
  at?: string;
}) {
  const { deviceId, at } = props;
  const api = useApi(ringApiRef);
  const [state, setState] = useState<{
    result?: RingSnapshotResult;
    error?: Error;
  }>({});
  useEffect(() => {
    let isGone = false;
    setState({});
    api.getSnapshot(deviceId, at ? { at } : {}).then(
      result => !isGone && setState({ result }),
      error => !isGone && setState({ error }),
    );
    return () => {
      isGone = true;
    };
  }, [api, deviceId, at]);

  const { error, result } = state;
  if (error) {
    return <RingError error={error} title="Could not get the snapshot" />;
  }
  if (!result) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={200} />
      </div>
    );
  }
  const { image } = result;
  if (!image) {
    return (
      <Text color="secondary" role="status">
        {at
          ? 'Ring has no snapshot of this event.'
          : 'Ring has no snapshot of the past day. There is one after the camera recorded something.'}
      </Text>
    );
  }
  return (
    <Flex direction="column" gap="2">
      <img
        src={`data:${image.contentType};base64,${image.data}`}
        alt={
          image.takenAt
            ? `Snapshot from ${formatTime(image.takenAt)}`
            : 'Snapshot'
        }
        style={{ width: '100%', height: 'auto', borderRadius: 4 }}
      />
      {image.takenAt && (
        <Text variant="body-small" color="secondary">
          Taken {formatTime(image.takenAt)}
        </Text>
      )}
    </Flex>
  );
}

/** The snapshot of an event. */
export function SnapshotDialog(props: {
  event: RingHistoryEvent;
  onClose: () => void;
}) {
  const { event, onClose } = props;
  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={720}>
      <DialogHeader>{describeEvent(event)}</DialogHeader>
      <DialogBody>
        <Snapshot deviceId={event.deviceId} at={snapshotTimeOf(event)} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
