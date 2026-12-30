import { LoggerService } from '@backstage/backend-plugin-api';
import { RingEvent } from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { SensorState } from '@beverts312/backstage-plugin-sensors-common';
import {
  SensorProvider,
  SensorStates,
} from '@beverts312/backstage-plugin-sensors-node';

/** Ring only says when motion starts, so it is taken to last this long. */
export const MOTION_MS = 60_000;

/**
 * Gives motion at Ring doorbells and cameras, by their device IDs, as Ring tells of it.
 * Nothing is known of a device until its first motion since the start, so until then it has
 * no reading: it isn't said to be still.
 */
export function createRingSensorProvider(options: {
  logger: LoggerService;
  ring: RingService;
}): SensorProvider {
  const { logger, ring } = options;
  /** When there last was motion at a device, in ms since 1970. */
  const motions = new Map<string, number>();
  const timers = new Map<string, NodeJS.Timeout>();
  /** What Ring last told of a connection, and when, as a list may be older. */
  const connections = new Map<string, { online: boolean; at: number }>();
  /**
   * When Ring last told of anything. Until then, there would have been word of motion too.
   * If its events stop coming in, this stays, and the readings become stale.
   */
  let lastHeardAt = 0;

  function toState(deviceId: string): SensorState {
    const reachable = connections.get(deviceId)?.online ?? false;
    const at = motions.get(deviceId);
    if (at === undefined) {
      return { reachable, readings: {} };
    }
    const now = Date.now();
    const detected = now < at + MOTION_MS;
    return {
      reachable,
      readings: {
        motion: {
          detected,
          lastDetectedAt: new Date(at).toISOString(),
          observedAt: new Date(detected ? now : lastHeardAt).toISOString(),
        },
      },
    };
  }

  async function getStates(): Promise<SensorStates> {
    const askedAt = Date.now();
    const devices = await ring.listDevices();
    const ids = new Set(devices.map(({ deviceId }) => deviceId));
    for (const { deviceId, online } of devices) {
      if ((connections.get(deviceId)?.at ?? 0) <= askedAt) {
        connections.set(deviceId, { online, at: askedAt });
      }
    }
    for (const deviceId of connections.keys()) {
      if (!ids.has(deviceId)) {
        forget(deviceId);
      }
    }
    return new Map([...ids].map(deviceId => [deviceId, toState(deviceId)]));
  }

  function forget(deviceId: string) {
    connections.delete(deviceId);
    motions.delete(deviceId);
    clearTimeout(timers.get(deviceId));
    timers.delete(deviceId);
  }

  function subscribe(onChange: (changed: SensorStates) => void) {
    const push = (deviceId: string) =>
      onChange(new Map([[deviceId, toState(deviceId)]]));

    function handleMotion(deviceId: string, at: number) {
      // Ring can tell of them late, and in another order.
      if (at <= (motions.get(deviceId) ?? 0)) {
        return;
      }
      motions.set(deviceId, at);
      clearTimeout(timers.get(deviceId));
      const left = at + MOTION_MS - Date.now();
      if (left > 0) {
        timers.set(
          deviceId,
          setTimeout(() => {
            timers.delete(deviceId);
            push(deviceId);
          }, left).unref(),
        );
      }
    }

    function handle(event: RingEvent) {
      const now = Date.now();
      if (event.type === 'link') {
        // It can be another account. This one isn't from Ring, so says nothing of its events.
        [...connections.keys()].forEach(forget);
      } else {
        lastHeardAt = now;
      }
      if (event.type === 'link' || event.type === 'devices') {
        getStates()
          .then(onChange)
          // The next poll gets it.
          .catch(error =>
            logger.debug('Could not update the Ring devices', error),
          );
        return;
      }
      const { deviceId } = event;
      // It has a connection, or there would be no word of it.
      const online = event.type === 'status' ? event.online : true;
      connections.set(deviceId, { online, at: now });
      if (event.type === 'motion') {
        // Not in the future, if the clocks differ.
        handleMotion(deviceId, Math.min(Date.parse(event.at), now));
      }
      push(deviceId);
    }

    const unsubscribe = ring.subscribe(handle);
    return () => {
      unsubscribe();
      timers.forEach(timer => clearTimeout(timer));
      timers.clear();
    };
  }

  return {
    id: 'ring',
    // Only for connections, of which Ring also tells.
    pollInterval: { minutes: 5 },
    getStates,
    subscribe,
  };
}
