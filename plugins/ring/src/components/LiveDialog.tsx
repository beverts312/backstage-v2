import { configApiRef, useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import { useEffect, useRef, useState } from 'react';
import { ringApiRef } from '../api';
import {
  LiveConnectionError,
  LivePlayer,
  LiveState,
  START,
  WATCH_MS,
} from '../LivePlayer';
import { RingError } from './RingError';

function Video(props: {
  media: MediaStream;
  isMuted: boolean;
  onPlaying: () => void;
}) {
  const { media, isMuted, onPlaying } = props;
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    ref.current!.srcObject = media;
  }, [media]);
  useEffect(() => {
    // React doesn't always set the attribute, and without it nothing plays by itself.
    ref.current!.muted = isMuted;
  }, [isMuted]);
  return (
    <video
      ref={ref}
      aria-label="Live video"
      autoPlay
      muted
      playsInline
      onPlaying={onPlaying}
      style={{
        gridArea: '1 / 1',
        width: '100%',
        height: '100%',
        minHeight: 0,
        objectFit: 'contain',
      }}
    />
  );
}

const MINUTES = WATCH_MS / 60_000;
/** The one in Ring's docs. */
const STUN_SERVERS = ['stun:stun.l.google.com:19302'];

/** Shows live video of a device until it is closed. **This is in the audit log.** */
export function LiveDialog(props: { device: RingDevice; onClose: () => void }) {
  const { device, onClose } = props;
  const { deviceId, hasBattery, name } = device;
  const api = useApi(ringApiRef);
  const configApi = useApi(configApiRef);
  const [state, setState] = useState<LiveState>(START);
  const [hasSound, setHasSound] = useState(false);
  const player = useRef<LivePlayer>();
  useEffect(() => {
    let isShown = true;
    const current = new LivePlayer({
      api,
      deviceId,
      stunServers:
        configApi.getOptionalStringArray('ring.live.stunServers') ??
        STUN_SERVERS,
      onChange: change => isShown && setState(change),
    });
    player.current = current;
    const stopIfHidden = () => document.hidden && current.stop('hidden');
    const stop = () => current.stop('hidden');
    document.addEventListener('visibilitychange', stopIfHidden);
    window.addEventListener('pagehide', stop);
    current.start();
    return () => {
      isShown = false;
      document.removeEventListener('visibilitychange', stopIfHidden);
      window.removeEventListener('pagehide', stop);
      current.stop();
    };
  }, [api, configApi, deviceId]);

  const { error, isAsking, reason, status, videos } = state;
  const isOver = status === 'stopped' || status === 'failed';
  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={960}>
      <DialogHeader>{name}, live</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="3">
          {!isOver && (
            <div
              style={{
                display: 'grid',
                height: 'min(60vh, 540px)',
                background: '#000',
                borderRadius: 4,
                overflow: 'hidden',
              }}
            >
              {videos
                .map(({ key, media }, i) => (
                  // The next one is behind, until it plays.
                  <Video
                    key={key}
                    media={media}
                    isMuted={!hasSound || i > 0}
                    onPlaying={() => player.current?.handlePlaying(key)}
                  />
                ))
                .reverse()}
            </div>
          )}
          {status === 'starting' && (
            <Text color="secondary" role="status">
              Connecting to the device…
            </Text>
          )}
          {isAsking && (
            <Alert
              status="warning"
              icon
              role="alert"
              title="Are you still watching?"
              description="The video stops in less than 30 seconds."
              customActions={
                <Button
                  variant="secondary"
                  onPress={() => player.current?.watchOn()}
                >
                  Watch on
                </Button>
              }
            />
          )}
          {status === 'stopped' && (
            <Alert
              status="info"
              icon
              role="status"
              title={
                reason === 'hidden'
                  ? 'The video stopped because the page was hidden'
                  : `The video stopped after ${MINUTES} minutes`
              }
            />
          )}
          {error instanceof LiveConnectionError && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="The video could not connect"
              description="It comes straight from Ring to this browser. A firewall, a VPN or the network that you are on can block it."
            />
          )}
          {error instanceof LiveConnectionError && error.message && (
            <Text variant="body-small" color="secondary">
              Details: {error.message}
            </Text>
          )}
          {error && !(error instanceof LiveConnectionError) && (
            <RingError error={error} title="Could not show live video" />
          )}
          {hasBattery && (
            <Text variant="body-small" color="secondary">
              Watching uses the battery of the device.
            </Text>
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {isOver ? (
          <Button onPress={() => player.current?.start()}>Watch again</Button>
        ) : (
          <Button variant="secondary" onPress={() => setHasSound(!hasSound)}>
            {hasSound ? 'Turn sound off' : 'Turn sound on'}
          </Button>
        )}
        <Button variant="secondary" onPress={onClose}>
          Close
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
