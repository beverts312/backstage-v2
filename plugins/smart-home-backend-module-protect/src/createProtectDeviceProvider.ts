import { isDeepStrictEqual } from 'util';
import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  describeProtectDevice,
  PROTECT_PROVIDER_ID,
  ProtectDevice,
  ProtectService,
} from '@beverts312/backstage-plugin-protect-node';
import { DeviceDiagnostics } from '@beverts312/backstage-plugin-smart-home-common';
import {
  DeviceError,
  DeviceProvider,
  DeviceProviderEvent,
} from '@beverts312/backstage-plugin-smart-home-node';
import { toDiagnostics, toReadings } from './toState';

const idOf = (device: ProtectDevice) => describeProtectDevice(device).deviceId;

/**
 * The devices of UniFi Protect, all from what the service has in memory. There is no
 * `setState`, so nothing can be changed.
 */
export function createProtectDeviceProvider(options: {
  logger: LoggerService;
  protect: ProtectService;
}): DeviceProvider {
  const { logger, protect } = options;

  const listOne = async (console: string) =>
    (await protect.listDevices(console)).filter(
      // One that measures nothing isn't in the catalog either. Without a capability,
      // everyone who may see lights could see it.
      ({ measures, type }) => type !== 'sensor' || measures.length > 0,
    );

  /** Those of every console that was reached. Fails if none was. */
  async function listAll(): Promise<ProtectDevice[]> {
    const results = await Promise.allSettled(
      protect.listConsoles().map(({ name }) => listOne(name)),
    );
    const lists = results.flatMap(result =>
      result.status === 'fulfilled' ? [result.value] : [],
    );
    if (!lists.length) {
      throw new ServiceUnavailableError(
        results
          .map(result => result.status === 'rejected' && result.reason.message)
          .join('; '),
      );
    }
    return lists.flat();
  }

  const readingsOf = (devices: ProtectDevice[]) =>
    new Map(
      devices
        .filter(({ measures }) => measures.length)
        .map(device => [
          idOf(device),
          {
            reachable: device.state.connected,
            readings: toReadings(device),
          },
        ]),
    );

  return {
    id: PROTECT_PROVIDER_ID,
    title: 'UniFi Protect',

    getStatus() {
      const consoles = protect.listConsoles();
      const online = consoles.filter(
        ({ connection }) => connection === 'connected',
      );
      if (!online.length) {
        return 'unavailable';
      }
      return online.length < consoles.length ? 'partial' : 'ok';
    },

    listDevices: async () => (await listAll()).map(describeProtectDevice),

    getStates: async deviceIds =>
      new Map(
        (await listAll())
          .map(device => [idOf(device), device] as const)
          .filter(([id]) => deviceIds.includes(id))
          .map(([id, device]) => [
            id,
            {
              reachable: device.state.connected,
              // Not its motion, which takes the permission for sensors.
              ...(device.type === 'camera' && { camera: {} }),
              diagnostics: toDiagnostics(device),
            },
          ]),
      ),

    camera: {
      async getSnapshot(id) {
        const slash = id.lastIndexOf('/');
        const camera = {
          console: id.slice(0, slash),
          deviceId: id.slice(slash + 1),
        };
        const known = (await protect.listDevices(camera.console)).find(
          ({ deviceId }) => deviceId === camera.deviceId,
        );
        // The console's own answer would be the same as for one that has no snapshots.
        if (known && !known.state.connected) {
          throw new DeviceError('The camera is offline', { status: 503 });
        }
        const image = await protect.getSnapshot(camera);
        return image && { ...image, takenAt: new Date() };
      },
    },

    // They are in memory, so this only confirms them. Changes are pushed.
    readings: { getKnownReadings: async () => readingsOf(await listAll()) },

    subscribe(listener) {
      const stops = protect
        .listConsoles()
        .map(({ name }) => follow(name, listener));
      return () => stops.forEach(stop => stop());
    },
  };

  function follow(
    console: string,
    listener: (event: DeviceProviderEvent) => void,
  ): () => void {
    let isStopped = false;
    /** What was last told, other than readings. */
    const known = new Map<string, object>();

    /** Whether something other than its readings is different. */
    function isDifferent(device: ProtectDevice): boolean {
      const { lastSeenAt, ...diagnostics }: DeviceDiagnostics =
        toDiagnostics(device);
      const now = { connected: device.state.connected, ...diagnostics };
      const before = known.get(device.deviceId);
      known.set(device.deviceId, now);
      return !isDeepStrictEqual(before, now);
    }

    async function tell(deviceIds?: string[]) {
      const devices = (await listOne(console)).filter(
        ({ deviceId }) => !deviceIds || deviceIds.includes(deviceId),
      );
      if (isStopped) {
        return;
      }
      const readings = readingsOf(devices);
      if (readings.size) {
        listener({ type: 'readings', readings });
      }
      const different = devices.filter(isDifferent);
      // Whether there was motion at a camera is not for those who may only see its status,
      // so they aren't told that something is different then.
      for (const [capability, types] of [
        ['sensor', ['sensor', 'floodlight']],
        ['camera', ['camera', 'recorder']],
      ] as const) {
        const ids = different
          .filter(({ type }) => (types as readonly string[]).includes(type))
          .map(idOf);
        if (ids.length) {
          listener({
            type: 'state',
            deviceIds: ids,
            capabilities: [capability],
          });
        }
      }
    }

    const stop = protect.subscribe(event => {
      if (event.console !== console || event.type === 'connection') {
        // With a connection, the state of its devices changes too.
        return;
      }
      if (event.type === 'devices') {
        listener({ type: 'devices' });
      }
      tell(event.type === 'state' ? event.deviceIds : undefined).catch(error =>
        logger.debug(`Could not tell of changes in Protect: ${error}`),
      );
    });
    return () => {
      isStopped = true;
      stop();
    };
  }
}
