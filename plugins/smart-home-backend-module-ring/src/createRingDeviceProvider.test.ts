import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { ServiceUnavailableError } from '@backstage/errors';
import {
  RingDevice,
  RingEvent,
} from '@beverts312/backstage-plugin-ring-common';
import {
  createRingService,
  RingLinkError,
  RingRateLimitError,
  RingService,
} from '@beverts312/backstage-plugin-ring-node';
import {
  FAKE_RING,
  FakeRing,
  MemoryLinkStore,
  RunningFakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import { DeviceProviderEvent } from '@beverts312/backstage-plugin-smart-home-node';
import { createRingDeviceProvider } from './createRingDeviceProvider';

const TOKEN_KEY = 'k'.repeat(32);
const { batteryCamera, doorbell, offlineCamera } = FAKE_RING;
const logger = mockServices.logger.mock();

describe('with the fake Ring', () => {
  let fake: FakeRing;
  let api: RunningFakeRing;
  let ring: ReturnType<typeof createRingService>;
  beforeEach(async () => {
    fake = new FakeRing();
    api = await fake.listen();
    const { clientId, clientSecret, hmacKey } = FAKE_RING;
    ring = createRingService({
      config: new ConfigReader({
        ring: {
          clientId,
          clientSecret,
          hmacKey,
          tokenKey: TOKEN_KEY,
          apiUrl: api.url,
        },
      }),
      logger,
    });
    ring.useLinkStore(fake.createLinkStore(TOKEN_KEY));
  });
  afterEach(async () => {
    ring.stop();
    await api.close();
  });
  const create = () => createRingDeviceProvider({ logger, ring });

  it('has cameras that also sense motion, and nothing to control', async () => {
    const provider = create();
    expect(await provider.listDevices()).toEqual(
      expect.arrayContaining([
        {
          deviceId: doorbell,
          name: 'Front door',
          type: 'doorbell',
          capabilities: {
            camera: { live: true, hasBattery: false },
            sensor: { measures: ['motion'] },
          },
        },
        expect.objectContaining({ deviceId: batteryCamera, type: 'camera' }),
      ]),
    );
    expect(provider.setState).toBeUndefined();
    expect(await provider.getStatus()).toBe('ok');
  });

  it('gives whether they are online, and their last event', async () => {
    const states = await create().getStates([doorbell, offlineCamera, 'x']);
    expect([...states.keys()].sort()).toEqual([doorbell, offlineCamera].sort());
    expect(states.get(doorbell)).toMatchObject({
      reachable: true,
      camera: {
        lastEvent: {
          kind: expect.stringMatching(/^(motion|ding)$/),
          at: expect.stringMatching(/Z$/),
        },
      },
    });
    expect(states.get(offlineCamera)).toMatchObject({ reachable: false });
  });

  it('gives the last snapshot, or none if there is none', async () => {
    const { camera } = create();
    expect(await camera!.getSnapshot(doorbell)).toMatchObject({
      contentType: 'image/jpeg',
      data: expect.any(Buffer),
    });
    expect(await camera!.getSnapshot(offlineCamera)).toBeUndefined();
  });

  it('starts and ends live video', async () => {
    const live = create().camera!.live!;
    const offer = 'v=0\r\na=recvonly\r\n';
    const started = await live.start(doorbell, offer);
    expect(started).toMatchObject({
      answer: expect.stringContaining('a=sendonly'),
      durationMs: 60_000,
    });
    expect((await live.start(batteryCamera, offer)).durationMs).toBe(30_000);
    expect(fake.liveCount).toBe(2);
    await live.end(started.session);
    await live.end(started.session);
    expect(fake.liveCount).toBe(1);
    await expect(live.start(offlineCamera, offer)).rejects.toMatchObject({
      name: 'DeviceError',
      message: 'The device is offline',
    });
  });

  it('says that no account is linked', async () => {
    ring.useLinkStore(new MemoryLinkStore());
    const provider = create();
    await expect(provider.listDevices()).rejects.toMatchObject({
      name: 'DeviceError',
      status: 409,
      message: 'No Ring account is linked',
    });
    expect(await provider.getStatus()).toBe('not-linked');
  });
});

describe('when something happens', () => {
  const START = Date.parse('2026-12-30T12:00:00.000Z');
  const at = (seconds: number) =>
    new Date(START + seconds * 1000).toISOString();
  const device = (deviceId: string): RingDevice => ({
    type: 'camera',
    deviceId,
    name: deviceId,
    online: true,
    hasBattery: false,
  });
  beforeEach(() => {
    jest.useFakeTimers({ now: START });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function create() {
    const listeners = new Set<(event: RingEvent) => void>();
    const service = {
      getLinkStatus: jest.fn(async () => 'linked' as const),
      listDevices: jest.fn(async () => [device('a'), device('b')]),
      listEvents: jest.fn(async (deviceId: string) => ({
        events: [
          {
            id: '1',
            deviceId,
            kind: 'motion' as const,
            start: at(-600),
            end: at(-590),
          },
        ],
      })),
      subscribe: (listener: (event: RingEvent) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const provider = createRingDeviceProvider({
      logger,
      ring: service as Partial<RingService> as RingService,
    });
    const events: DeviceProviderEvent[] = [];
    const stop = provider.subscribe!(event => events.push(event));
    return {
      emit: (event: RingEvent) => listeners.forEach(each => each(event)),
      events,
      lastEventOf: async (id: string) =>
        (await provider.getStates([id])).get(id) as object,
      listeners,
      provider,
      service,
      stop,
    };
  }
  const motion = (seconds: number): RingEvent => ({
    type: 'motion',
    deviceId: 'a',
    at: at(seconds),
    detection: 'person',
  });

  it('tells of it by capability, as not everyone may know', async () => {
    const { emit, events } = create();
    emit(motion(0));
    expect(events).toEqual([
      { type: 'state', deviceIds: ['a'], capabilities: ['camera'] },
      {
        type: 'readings',
        readings: new Map([
          [
            'a',
            {
              reachable: true,
              readings: {
                motion: {
                  detected: true,
                  lastDetectedAt: at(0),
                  observedAt: at(0),
                },
              },
            },
          ],
        ]),
      },
    ]);
    // Not what moved.
    expect(JSON.stringify(events)).not.toContain('person');
    events.length = 0;
    // Only the camera knows of this.
    emit({ type: 'ding', deviceId: 'a', at: at(0) });
    expect(events[0]).toMatchObject({ capabilities: ['camera'] });
  });

  it('knows the last event at once, and does not ask Ring each time', async () => {
    const { emit, lastEventOf, service } = create();
    const last = (kind: string, seconds: number) => ({
      reachable: true,
      camera: { lastEvent: { kind, at: at(seconds) } },
    });
    expect(await lastEventOf('a')).toEqual(last('motion', -600));
    emit({ type: 'ding', deviceId: 'a', at: at(0) });
    emit(motion(-20));
    expect(await lastEventOf('a')).toEqual(last('ding', 0));
    expect(service.listEvents).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(5 * 60_000);
    // What Ring has listed is older than what it told.
    expect(await lastEventOf('a')).toEqual(last('ding', 0));
    expect(service.listEvents).toHaveBeenCalledTimes(2);
    // It can be another account.
    emit({ type: 'link' });
    expect(await lastEventOf('a')).toEqual(last('motion', -600));
  });

  it('works without the last event', async () => {
    const { lastEventOf, service } = create();
    service.listEvents.mockRejectedValue(new RingRateLimitError('wait'));
    expect(await lastEventOf('a')).toEqual({ reachable: true, camera: {} });
  });

  it('asks for the list once in 30 seconds, or after an event', async () => {
    const { emit, provider, service } = create();
    await Promise.all([provider.listDevices(), provider.listDevices()]);
    await provider.getStates(['a']);
    expect(service.listDevices).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30_000);
    await provider.listDevices();
    expect(service.listDevices).toHaveBeenCalledTimes(2);

    service.listDevices.mockResolvedValue([
      { ...device('a'), online: false },
      device('b'),
    ]);
    emit({ type: 'status', deviceId: 'a', online: false });
    expect((await provider.getStates(['a'])).get('a')).toMatchObject({
      reachable: false,
    });
    expect(service.listDevices).toHaveBeenCalledTimes(3);
  });

  it('tells of other devices, and of another account', async () => {
    const { emit, events } = create();
    emit({ type: 'devices' });
    emit({ type: 'link' });
    expect(events).toEqual([{ type: 'devices' }, { type: 'devices' }]);
  });

  it.each([
    [new RingRateLimitError('wait'), 429, 'unavailable'],
    [new ServiceUnavailableError('down'), 502, 'unavailable'],
    // The link says so itself.
    [new RingLinkError('expired'), 409, 'ok'],
  ])('says why it can not be used: %s', async (error, status, expected) => {
    const { provider, service } = create();
    service.listDevices.mockRejectedValueOnce(error);
    await expect(provider.listDevices()).rejects.toMatchObject({
      message: error.message,
      status,
    });
    expect(await provider.getStatus()).toBe(expected);
    // It isn't kept.
    await provider.listDevices();
    expect(await provider.getStatus()).toBe('ok');
  });

  it('hides what went wrong here', async () => {
    const { provider, service } = create();
    const error = new Error('at 10.0.0.1');
    service.listDevices.mockRejectedValueOnce(error);
    await expect(provider.listDevices()).rejects.toBe(error);
  });

  it('stops', () => {
    const { emit, events, listeners, stop } = create();
    emit(motion(0));
    events.length = 0;
    stop();
    expect(listeners.size).toBe(0);
    jest.advanceTimersByTime(120_000);
    expect(events).toEqual([]);
  });
});
