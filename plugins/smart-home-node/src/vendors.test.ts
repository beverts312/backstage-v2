/**
 * A sketch of the vendor that fits the contract least easily, to find out before it moves to
 * it whether it is wide enough. Its real module replaces this.
 */
import type { RingDevice } from '@beverts312/backstage-plugin-ring-common';
import type { RingService } from '@beverts312/backstage-plugin-ring-node';
import { DeviceProvider } from './types';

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
