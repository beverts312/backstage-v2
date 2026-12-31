/**
 * Sketches of the vendors that fit the shared types least easily, to find out
 * before the backend is built whether those are wide enough. The contract is the
 * one planned for `smart-home-node`, which will replace this.
 */
import type {
  NestState,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
// eslint-disable-next-line @backstage/no-mixed-plugin-imports -- only types, in a test
import type { NestService } from '@beverts312/backstage-plugin-nest-node';
import type { RingDevice } from '@beverts312/backstage-plugin-ring-common';
// eslint-disable-next-line @backstage/no-mixed-plugin-imports -- only types, in a test
import type { RingService } from '@beverts312/backstage-plugin-ring-node';
import {
  DeviceChange,
  DeviceDescription,
  DeviceState,
  SensorReadings,
} from './index';

interface DeviceProvider {
  id: string;
  listDevices(): Promise<DeviceDescription[]>;
  getStates(ids: string[]): Promise<Map<string, DeviceState>>;
  setState?(id: string, change: DeviceChange): Promise<DeviceState>;
  camera?: {
    getSnapshot(id: string): Promise<{ data: Buffer; contentType: string }>;
    live?: {
      start(
        id: string,
        offer: string,
      ): Promise<{ answer: string; session: string }>;
      end(session: string): Promise<void>;
    };
  };
  readings?: {
    getKnownReadings(): Promise<Map<string, SensorReadings>>;
  };
  subscribe?(listener: (deviceIds?: string[]) => void): () => void;
}

const toNestState = ({ reachable, ...thermostat }: NestState): DeviceState => ({
  reachable,
  thermostat,
});

function createNestProvider(nest: NestService): DeviceProvider {
  return {
    id: 'nest',
    listDevices: async () =>
      (await nest.listDevices()).map(
        ({ deviceId, name, room, scale, modes, eco, limits }) => ({
          deviceId,
          name,
          type: 'thermostat',
          capabilities: {
            thermostat: { scale, modes, eco, limits },
            sensor: { measures: ['temperature', 'humidity'] },
          },
          roomHint: room,
        }),
      ),
    getStates: async ids =>
      new Map(
        await Promise.all(
          ids.map(
            async id => [id, toNestState(await nest.getState(id))] as const,
          ),
        ),
      ),
    async setState(id, change) {
      if (!('thermostat' in change)) {
        throw new Error('Not a thermostat change');
      }
      return toNestState(await nest.setState(id, change.thermostat));
    },
    readings: {
      getKnownReadings: async () =>
        new Map(
          (await nest.getKnownStates()).map(
            ({
              deviceId,
              observedAt,
              state: { temperatureCelsius: value },
            }) => [
              deviceId,
              observedAt && value !== undefined
                ? { temperature: { value, observedAt } }
                : {},
            ],
          ),
        ),
    },
    subscribe: listener =>
      nest.subscribe(event =>
        listener(event.type === 'state' ? event.deviceIds : undefined),
      ),
  };
}

function createRingProvider(ring: RingService): DeviceProvider {
  return {
    id: 'ring',
    listDevices: async () =>
      (await ring.listDevices()).map(
        ({ deviceId, name, type, hasBattery }) => ({
          deviceId,
          name,
          type,
          capabilities: {
            camera: { live: true, hasBattery },
            sensor: { measures: ['motion'] },
          },
        }),
      ),
    getStates: async ids =>
      new Map(
        (await ring.listDevices())
          .filter(({ deviceId }) => ids.includes(deviceId))
          .map(({ deviceId, online, lastSeenAt }) => [
            deviceId,
            { reachable: online, camera: {}, diagnostics: { lastSeenAt } },
          ]),
      ),
    camera: {
      getSnapshot: id => ring.getSnapshot(id),
      live: {
        async start(id, offer) {
          const { answer, sessionUrl } = await ring.startLive(id, offer);
          return { answer, session: sessionUrl };
        },
        end: session => ring.endLive(session),
      },
    },
    subscribe: listener =>
      ring.subscribe(event =>
        listener('deviceId' in event ? [event.deviceId] : undefined),
      ),
  };
}

describe('the shared types', () => {
  it('fit a thermostat that is also a sensor', async () => {
    const thermostat: NestThermostat = {
      type: 'thermostat',
      deviceId: 'a',
      name: 'Hallway',
      room: 'Hall',
      scale: 'fahrenheit',
      modes: ['heat', 'off'],
      eco: true,
      limits: { minCelsius: 10, maxCelsius: 30 },
    };
    const state: NestState = { reachable: true, mode: 'heat', heatCelsius: 20 };
    const setState = jest.fn(async (_id, change) => ({ ...state, ...change }));
    const provider = createNestProvider({
      listDevices: async () => [thermostat],
      setState,
    } as Partial<NestService> as NestService);

    const [device] = await provider.listDevices();
    expect(Object.keys(device.capabilities)).toEqual(['thermostat', 'sensor']);
    expect(device.roomHint).toBe('Hall');
    await expect(
      provider.setState!('a', { thermostat: { heatCelsius: 21 } }),
    ).resolves.toEqual({
      reachable: true,
      thermostat: { mode: 'heat', heatCelsius: 21 },
    });
    expect(setState).toHaveBeenCalledWith('a', { heatCelsius: 21 });
  });

  it('fit a doorbell with live video, and that nothing can be set on', async () => {
    const doorbell: RingDevice = {
      type: 'doorbell',
      deviceId: 'b',
      name: 'Front door',
      online: false,
      hasBattery: true,
    };
    const provider = createRingProvider({
      listDevices: async () => [doorbell],
      startLive: async () => ({ answer: 'sdp', sessionUrl: 'secret' }),
    } as Partial<RingService> as RingService);

    const [device] = await provider.listDevices();
    expect(device.capabilities).toEqual({
      camera: { live: true, hasBattery: true },
      sensor: { measures: ['motion'] },
    });
    expect((await provider.getStates(['b'])).get('b')?.reachable).toBe(false);
    await expect(provider.camera!.live!.start('b', 'offer')).resolves.toEqual({
      answer: 'sdp',
      session: 'secret',
    });
    expect(provider.setState).toBeUndefined();
  });
});
