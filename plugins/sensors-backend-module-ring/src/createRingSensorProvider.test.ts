import { mockServices } from '@backstage/backend-test-utils';
import {
  RingDevice,
  RingEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { SensorStates } from '@beverts312/backstage-plugin-sensors-node';
import { createRingSensorProvider } from './createRingSensorProvider';

const START = Date.parse('2026-12-30T12:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();
const device = (deviceId: string, online = true): RingDevice => ({
  type: 'camera',
  deviceId,
  name: deviceId,
  online,
  hasBattery: false,
});
const motion = (deviceId: string, seconds: number): RingEvent => ({
  type: 'motion',
  deviceId,
  at: at(seconds),
  detection: 'person',
});

describe('createRingSensorProvider', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: START });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  function create(devices = [device('a'), device('b')]) {
    let listener: ((event: RingEvent) => void) | undefined;
    const listDevices = jest.fn(async () => devices);
    const provider = createRingSensorProvider({
      logger: mockServices.logger.mock(),
      ring: {
        listDevices,
        subscribe: (added: (event: RingEvent) => void) => {
          listener = added;
          return () => {
            listener = undefined;
          };
        },
      } as Partial<RingService> as RingService,
    });
    const pushes: Array<{ [id: string]: unknown }> = [];
    const stop = provider.subscribe!((changed: SensorStates) =>
      pushes.push(Object.fromEntries(changed)),
    );
    return {
      listDevices,
      pushes,
      stop,
      emit: (event: RingEvent) => listener?.(event),
      isListening: () => listener !== undefined,
      get: async () => Object.fromEntries(await provider.getStates()),
    };
  }
  const wait = (seconds: number) => jest.advanceTimersByTime(seconds * 1000);

  it('has no motion reading until there is motion', async () => {
    const { get } = create([device('a'), device('b', false)]);
    expect(await get()).toEqual({
      a: { reachable: true, readings: {} },
      b: { reachable: false, readings: {} },
    });
  });

  it('says that there is motion for a minute, and then when it was', async () => {
    const { emit, get, pushes } = create();
    await get();
    wait(2);
    emit(motion('a', 0));
    expect(pushes).toEqual([
      {
        a: {
          reachable: true,
          readings: {
            motion: {
              detected: true,
              lastDetectedAt: at(0),
              observedAt: at(2),
            },
          },
        },
      },
    ]);
    wait(57);
    expect(pushes).toHaveLength(1);
    expect((await get()).a.readings.motion?.detected).toBe(true);
    wait(1);
    expect(pushes[1]).toMatchObject({
      a: { readings: { motion: { detected: false, lastDetectedAt: at(0) } } },
    });
    expect((await get()).b.readings).toEqual({});
  });

  it('goes on with more motion, also if it is told in another order', async () => {
    const { emit, get, pushes } = create();
    await get();
    emit(motion('a', 0));
    wait(40);
    emit(motion('a', 40));
    emit(motion('a', 20));
    wait(59);
    expect((await get()).a.readings.motion).toMatchObject({
      detected: true,
      lastDetectedAt: at(40),
    });
    wait(1);
    expect(pushes.at(-1)).toMatchObject({
      a: { readings: { motion: { detected: false } } },
    });
  });

  it('only says when it was if Ring tells of it late', async () => {
    const { emit, pushes } = create();
    wait(300);
    emit(motion('a', 0));
    expect(pushes).toMatchObject([
      {
        a: { readings: { motion: { detected: false, lastDetectedAt: at(0) } } },
      },
    ]);
  });

  it('confirms that there is no motion only while events come in', async () => {
    const { emit, get } = create();
    const observedAt = async () => (await get()).a.readings.motion?.observedAt;
    await get();
    emit(motion('a', 0));
    wait(3600);
    expect(await observedAt()).toBe(at(0));
    emit({ type: 'ding', deviceId: 'b', at: at(3600) });
    wait(3600);
    expect(await observedAt()).toBe(at(3600));
  });

  it('knows of connections from events, and from Ring', async () => {
    const devices = [device('a'), device('b')];
    const { emit, get, listDevices, pushes } = create(devices);
    await get();
    emit(motion('a', 0));
    emit({ type: 'status', deviceId: 'a', online: false });
    expect(pushes.at(-1)).toMatchObject({
      a: { reachable: false, readings: { motion: { lastDetectedAt: at(0) } } },
    });
    // The list was asked for before.
    listDevices.mockImplementationOnce(async () => {
      wait(1);
      emit({ type: 'status', deviceId: 'b', online: false });
      return devices;
    });
    expect(await get()).toMatchObject({
      a: { reachable: true },
      b: { reachable: false },
    });
  });

  it('looks again after a change of devices, and forgets with another account', async () => {
    const devices = [device('a')];
    const { emit, get, pushes } = create(devices);
    await get();
    emit(motion('a', 0));
    devices.push(device('c'));
    emit({ type: 'devices' });
    await jest.advanceTimersByTimeAsync(0);
    expect(pushes.at(-1)).toMatchObject({
      a: { readings: { motion: { detected: true } } },
      c: { reachable: true, readings: {} },
    });
    emit({ type: 'link' });
    await jest.advanceTimersByTimeAsync(0);
    expect(pushes.at(-1)).toMatchObject({ a: { readings: {} } });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('fails if Ring can not be asked', async () => {
    const { get, listDevices } = create();
    listDevices.mockRejectedValue(new Error('down'));
    await expect(get()).rejects.toThrow('down');
  });

  it('stops', async () => {
    const { emit, isListening, stop } = create();
    emit(motion('a', 0));
    stop();
    expect(isListening()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });
});
