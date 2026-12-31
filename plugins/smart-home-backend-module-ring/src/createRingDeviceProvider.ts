import { LoggerService } from '@backstage/backend-plugin-api';
import {
  RING_PROVIDER_ID,
  RingDevice,
} from '@beverts312/backstage-plugin-ring-common';
import {
  createRingReadings,
  RingService,
  toRingDeviceDescription,
} from '@beverts312/backstage-plugin-ring-node';
import {
  CameraState,
  DeviceState,
} from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
} from '@beverts312/backstage-plugin-smart-home-node';

/** What most devices allow. Ring doesn't say how long it is for one. */
const BATTERY_MS = 30_000;
const MAINS_MS = 60_000;
/** Every request needs the list, and Ring says when something in it is different. */
const LIST_MS = 30_000;
/** Ring tells of events too, so this is only for those that it didn't tell of. */
const LAST_EVENT_MS = 5 * 60_000;

type LastEvent = NonNullable<CameraState['lastEvent']>;

/** Lets users see why, if it is because of Ring and not of this backend. */
function toPublic(error: unknown): Error {
  const { message, name } = error as Error;
  switch (name) {
    case 'RingLinkError':
      return new DeviceError(message, { status: 409 });
    case 'RingRateLimitError':
      return new DeviceError(message, { status: 429 });
    // Such as that a camera is offline. It has no addresses.
    case 'ServiceUnavailableError':
      return new DeviceError(message);
    default:
      return error as Error;
  }
}

async function publicly<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw toPublic(error);
  }
}

/** The doorbells and cameras of the linked Ring account. */
export function createRingDeviceProvider(options: {
  logger: LoggerService;
  ring: RingService;
}): DeviceProvider {
  const { logger, ring } = options;
  let isAvailable = true;

  let list: { devices: Promise<RingDevice[]>; until: number } | undefined;
  function listDevices(): Promise<RingDevice[]> {
    if (list && Date.now() < list.until) {
      return list.devices;
    }
    const devices = ring.listDevices();
    const current = { devices, until: Date.now() + LIST_MS };
    list = current;
    devices.then(
      () => {
        isAvailable = true;
      },
      ({ name }) => {
        // `getStatus` says so itself if it is because of the link.
        isAvailable = name === 'RingLinkError';
        if (list === current) {
          list = undefined;
        }
      },
    );
    return devices;
  }

  const lastEvents = new Map<
    string,
    { event?: LastEvent; until: number; asked?: Promise<void> }
  >();
  function setLastEvent(deviceId: string, event: LastEvent) {
    const known = lastEvents.get(deviceId) ?? { until: 0 };
    // Ring can tell of them late, and in another order.
    if (!known.event || known.event.at < event.at) {
      known.event = event;
    }
    lastEvents.set(deviceId, known);
  }
  /** What is known of it. A camera can be used without, so this never fails. */
  async function getLastEvent(
    deviceId: string,
  ): Promise<LastEvent | undefined> {
    const known = lastEvents.get(deviceId) ?? { until: 0 };
    lastEvents.set(deviceId, known);
    if (Date.now() >= known.until) {
      known.until = Date.now() + LAST_EVENT_MS;
      known.asked = ring
        .listEvents(deviceId, { kinds: ['motion', 'ding'] })
        .then(({ events: [last] }) => {
          // Not if another account was linked meanwhile.
          if (last && lastEvents.get(deviceId) === known) {
            setLastEvent(deviceId, {
              kind: last.kind === 'ding' ? 'ding' : 'motion',
              at: last.start,
            });
          }
        })
        .catch(error =>
          logger.debug('Could not get the last event of a Ring device', error),
        );
    }
    await known.asked;
    return known.event;
  }

  async function toState(device: RingDevice): Promise<DeviceState> {
    const { deviceId, lastSeenAt, online } = device;
    const lastEvent = await getLastEvent(deviceId);
    return {
      reachable: online,
      camera: { ...(lastEvent && { lastEvent }) },
      ...(lastSeenAt && { diagnostics: { lastSeenAt } }),
    };
  }

  const readings = createRingReadings({
    logger,
    ring: { listDevices, subscribe: listener => ring.subscribe(listener) },
  });

  return {
    id: RING_PROVIDER_ID,
    title: 'Ring',

    async getStatus() {
      const link = await ring.getLinkStatus();
      if (link === 'off') {
        return 'not-configured';
      }
      if (link !== 'linked') {
        return 'not-linked';
      }
      return isAvailable ? 'ok' : 'unavailable';
    },

    listDevices: () =>
      publicly(async () => (await listDevices()).map(toRingDeviceDescription)),

    getStates: deviceIds =>
      publicly(async () => {
        const devices = (await listDevices()).filter(({ deviceId }) =>
          deviceIds.includes(deviceId),
        );
        return new Map(
          await Promise.all(
            devices.map(
              async device => [device.deviceId, await toState(device)] as const,
            ),
          ),
        );
      }),

    camera: {
      getSnapshot: deviceId =>
        publicly(async () => {
          try {
            return await ring.getSnapshot(deviceId);
          } catch (error) {
            // As with a new camera.
            if ((error as Error).name === 'NotFoundError') {
              return undefined;
            }
            throw error;
          }
        }),
      live: {
        start: (deviceId, offer) =>
          publicly(async () => {
            const device = (await listDevices()).find(
              each => each.deviceId === deviceId,
            );
            const { answer, sessionUrl } = await ring.startLive(
              deviceId,
              offer,
            );
            return {
              answer,
              session: sessionUrl,
              durationMs: device?.hasBattery ? BATTERY_MS : MAINS_MS,
            };
          }),
        end: session => ring.endLive(session),
      },
    },

    readings: {
      // Only for connections, of which Ring also tells.
      pollInterval: { minutes: 5 },
      getKnownReadings: () => publicly(readings.getAll),
    },

    subscribe(listener) {
      // Before the readings, which ask for the list.
      const stopEvents = ring.subscribe(event => {
        list = undefined;
        if (event.type === 'link') {
          // It can be another account.
          lastEvents.clear();
        }
        if (event.type === 'link' || event.type === 'devices') {
          listener({ type: 'devices' });
          return;
        }
        const { deviceId } = event;
        if (event.type !== 'status') {
          setLastEvent(deviceId, { kind: event.type, at: event.at });
        }
        listener({
          type: 'state',
          deviceIds: [deviceId],
          capabilities: ['camera'],
        });
      });
      const stopReadings = readings.subscribe(changed =>
        listener({ type: 'readings', readings: changed }),
      );
      return () => {
        stopEvents();
        stopReadings();
      };
    },
  };
}
