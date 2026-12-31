/**
 * Sketches of the vendors that fit the contract least easily, to find out before they move
 * to it whether it is wide enough. Their real modules replace this.
 */
import type {
  NestState,
  NestThermostat,
} from '@beverts312/backstage-plugin-nest-common';
import type { NestService } from '@beverts312/backstage-plugin-nest-node';
import type { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import type { RingService } from '@beverts312/backstage-plugin-ring-node';
import { DeviceState } from '@beverts312/backstage-plugin-smart-home-common';
import { DeviceProvider } from './types';

const toNestState = ({ reachable, ...thermostat }: NestState): DeviceState => ({
  reachable,
  thermostat,
});

function createNestProvider(nest: NestService): DeviceProvider {
  return {
    id: 'nest',
    title: 'Nest',
    getStatus: () => (nest.isConfigured() ? 'ok' : 'not-configured'),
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
            ({ deviceId, observedAt, state }) => {
              const { reachable, temperatureCelsius: value } = state;
              const isKnown = observedAt && value !== undefined;
              return [
                deviceId,
                {
                  reachable,
                  readings: isKnown
                    ? { temperature: { value, observedAt } }
                    : {},
                },
              ];
            },
          ),
        ),
    },
    subscribe: listener =>
      nest.subscribe(event =>
        listener(
          event.type === 'state'
            ? { ...event, capabilities: ['thermostat', 'sensor'] }
            : event,
        ),
      ),
  };
}

function createRingProvider(ring: RingService): DeviceProvider {
  return {
    id: 'ring',
    title: 'Ring',
    getStatus: async () => {
      const status = await ring.getLinkStatus();
      if (status === 'off') {
        return 'not-configured';
      }
      return status === 'linked' ? 'ok' : 'not-linked';
    },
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
          return { answer, session: sessionUrl, durationMs: 30_000 };
        },
        end: session => ring.endLive(session),
      },
    },
    subscribe: listener =>
      ring.subscribe(event =>
        listener(
          'deviceId' in event
            ? {
                type: 'state',
                deviceIds: [event.deviceId],
                capabilities: ['camera'],
              }
            : { type: 'devices' },
        ),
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
    expect((await provider.getStates(['b'])).get('b')).toMatchObject({
      reachable: false,
    });
    await expect(provider.camera!.live!.start('b', 'offer')).resolves.toEqual({
      answer: 'sdp',
      session: 'secret',
      durationMs: 30_000,
    });
    expect(provider.setState).toBeUndefined();
  });
});
