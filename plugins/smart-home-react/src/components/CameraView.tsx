import { useApi } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Flex, Skeleton, Text } from '@backstage/ui';
import {
  CameraCapabilities,
  CameraState,
  cameraViewPermission,
  SnapshotResult,
} from '@beverts312/backstage-plugin-smart-home-common';
import { useEffect, useState } from 'react';
import { smartHomeApiRef } from '../api';
import { LiveDialog } from '../live/LiveDialog';
import { DeviceError } from './DeviceError';
import { Time } from './Time';

const EVENTS = { motion: 'Motion', ding: 'Doorbell press' };

/** **Each time it is mounted is in the audit log**, so only when someone asks. */
function Snapshot({ entityRef, name }: { entityRef: string; name: string }) {
  const api = useApi(smartHomeApiRef);
  const [{ error, result }, setState] = useState<{
    result?: SnapshotResult;
    error?: Error;
  }>({});
  useEffect(() => {
    let isGone = false;
    setState({});
    api.getSnapshot(entityRef).then(
      value => !isGone && setState({ result: value }),
      reason => !isGone && setState({ error: reason }),
    );
    return () => {
      isGone = true;
    };
  }, [api, entityRef]);

  if (error) {
    return (
      <DeviceError
        error={error}
        title="Could not get the snapshot"
        isFollowed={false}
      />
    );
  }
  if (!result) {
    return (
      <div role="status" aria-label="Loading the snapshot">
        <Skeleton height={200} />
      </div>
    );
  }
  const { image } = result;
  if (!image) {
    return (
      <Text color="secondary" role="status">
        The camera has no snapshot. There can be one after it recorded
        something.
      </Text>
    );
  }
  const { contentType, data, takenAt } = image;
  return (
    <Flex direction="column" gap="2">
      <img
        src={`data:${contentType};base64,${data}`}
        alt={
          takenAt
            ? `Snapshot of ${name} from ${new Date(takenAt).toLocaleString()}`
            : `Snapshot of ${name}`
        }
        style={{ width: '100%', height: 'auto', borderRadius: 4 }}
      />
      {takenAt && (
        <Text variant="body-small" color="secondary">
          Taken <Time at={takenAt} />
        </Text>
      )}
    </Flex>
  );
}

/**
 * The last event of a camera and, for those who may see them, its last snapshot and live
 * video. It gets neither until someone asks, as both are in the audit log.
 *
 * @public
 */
export function CameraView(props: {
  entityRef: string;
  /** What to call it, above live video and in the text for an image. */
  name: string;
  capabilities: CameraCapabilities;
  state?: CameraState;
}) {
  const { capabilities, entityRef, name, state } = props;
  const permission = usePermission({ permission: cameraViewPermission });
  /** How often a snapshot was asked for. */
  const [snapshots, setSnapshots] = useState(0);
  const [isWatching, setWatching] = useState(false);
  const last = state?.lastEvent;
  return (
    <Flex direction="column" gap="3">
      {/* Not that there was none, as some vendors only tell of motion in readings. */}
      {last && (
        <Text>
          {EVENTS[last.kind]} <Time at={last.at} />
        </Text>
      )}
      {permission.allowed && (
        <>
          {snapshots > 0 && (
            <Snapshot key={snapshots} entityRef={entityRef} name={name} />
          )}
          <Flex gap="2" style={{ flexWrap: 'wrap' }}>
            {capabilities.live && (
              <Button variant="secondary" onPress={() => setWatching(true)}>
                Watch live
              </Button>
            )}
            <Button
              variant="secondary"
              onPress={() => setSnapshots(snapshots + 1)}
            >
              {snapshots ? 'Look for a newer snapshot' : 'Show last snapshot'}
            </Button>
          </Flex>
        </>
      )}
      {!permission.loading && !permission.allowed && (
        <Text variant="body-small" color="secondary">
          You are not allowed to see snapshots and live video.
        </Text>
      )}
      {isWatching && permission.allowed && (
        <LiveDialog
          entityRef={entityRef}
          name={name}
          hasBattery={capabilities.hasBattery}
          onClose={() => setWatching(false)}
        />
      )}
    </Flex>
  );
}
