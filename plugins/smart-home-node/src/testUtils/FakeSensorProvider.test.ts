import { isStale } from '@beverts312/backstage-plugin-smart-home-common';
import { DeviceProviderEvent, DeviceReadings } from '../types';
import { FakeSensorProvider } from './FakeSensorProvider';
import { FAKE_SENSOR } from './fixtures';

const HOUR = 60 * 60_000;

describe('FakeSensorProvider', () => {
  const stateOf = async (fake: FakeSensorProvider, id: string) =>
    (await fake.readings.getKnownReadings()).get(id)!;
  const measuresOf = ({ readings }: DeviceReadings) => Object.keys(readings);

  afterEach(() => jest.useRealTimers());

  it('has a sensor of each sort', async () => {
    const states = await new FakeSensorProvider().readings.getKnownReadings();
    expect(states.size).toBe(7);
    const get = (id: string) => states.get(id)!;
    expect(measuresOf(get(FAKE_SENSOR.all))).toEqual([
      'temperature',
      'humidity',
      'light',
      'motion',
    ]);
    expect(measuresOf(get(FAKE_SENSOR.climate))).toEqual([
      'temperature',
      'humidity',
    ]);
    expect(measuresOf(get(FAKE_SENSOR.motion))).toEqual(['motion']);
    expect(measuresOf(get(FAKE_SENSOR.contact))).toEqual(['contact']);
    expect(measuresOf(get(FAKE_SENSOR.leak))).toEqual(['leak']);
    expect(
      [...states].filter(([, s]) => !s.reachable).map(([id]) => id),
    ).toEqual([FAKE_SENSOR.unreachable]);
    const stale = [...states].filter(([, { readings }]) =>
      Object.values(readings).some(r => isStale(r, { staleAfterMs: 2 * HOUR })),
    );
    expect(stale.map(([id]) => id)).toEqual([FAKE_SENSOR.stale]);
  });

  it('says what each can measure', async () => {
    const fake = new FakeSensorProvider();
    const devices = await fake.listDevices();
    expect(devices).toHaveLength(7);
    expect(devices).toContainEqual({
      deviceId: FAKE_SENSOR.climate,
      name: FAKE_SENSOR.climate,
      type: 'sensor',
      capabilities: { sensor: { measures: ['temperature', 'humidity'] } },
    });
    const states = await fake.getStates([FAKE_SENSOR.climate, 'nothing']);
    expect([...states.keys()]).toEqual([FAKE_SENSOR.climate]);
  });

  it('confirms readings, except those that stopped', async () => {
    jest.useFakeTimers({ now: 10 * 24 * HOUR });
    const fake = new FakeSensorProvider();
    jest.setSystemTime(11 * 24 * HOUR);
    const ageOf = async (id: string) =>
      Date.now() -
      Date.parse((await stateOf(fake, id)).readings.temperature!.observedAt);
    expect(await ageOf(FAKE_SENSOR.climate)).toBe(0);
    expect(await ageOf(FAKE_SENSOR.stale)).toBe(4 * 24 * HOUR);
    expect(await ageOf(FAKE_SENSOR.unreachable)).toBeGreaterThan(24 * HOUR);
    fake.set(FAKE_SENSOR.stale, { temperature: 20 });
    expect(await ageOf(FAKE_SENSOR.stale)).toBe(0);
  });

  it('pushes what is set, and keeps the rest', async () => {
    const fake = new FakeSensorProvider();
    const onChange = jest.fn();
    const stop = fake.subscribe(onChange);
    fake.set(FAKE_SENSOR.all, { temperature: 30, motion: true });
    const [[{ readings: changed }]] = onChange.mock.calls;
    expect([...changed.keys()]).toEqual([FAKE_SENSOR.all]);
    expect(changed.get(FAKE_SENSOR.all)).toMatchObject({
      reachable: true,
      readings: {
        temperature: { value: 30 },
        humidity: { value: 45 },
        motion: { detected: true, lastDetectedAt: expect.any(String) },
      },
    });
    fake.set(FAKE_SENSOR.all, { motion: false, reachable: false });
    expect(await stateOf(fake, FAKE_SENSOR.all)).toMatchObject({
      reachable: false,
      readings: {
        temperature: { value: 30 },
        motion: { detected: false, lastDetectedAt: expect.any(String) },
      },
    });
    stop();
    fake.set(FAKE_SENSOR.all, { temperature: 10 });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(() => fake.set('nothing', {})).toThrow(/no fake sensor 'nothing'/);
  });

  it('opens and closes a door, and starts and ends a leak', async () => {
    jest.useFakeTimers({ now: 0 });
    const at = (minutes: number) => new Date(minutes * 60_000).toISOString();
    const fake = new FakeSensorProvider();
    const readings = async () => ({
      ...(await stateOf(fake, FAKE_SENSOR.contact)).readings,
      ...(await stateOf(fake, FAKE_SENSOR.leak)).readings,
    });
    const set = (minutes: number, is: boolean) => {
      jest.setSystemTime(minutes * 60_000);
      fake.set(FAKE_SENSOR.contact, { contact: is });
      fake.set(FAKE_SENSOR.leak, { leak: is });
    };
    expect(await readings()).toEqual({
      contact: { open: false, observedAt: at(0) },
      leak: { detected: false, observedAt: at(0) },
    });
    set(1, true);
    set(2, true);
    expect(await readings()).toEqual({
      contact: { open: true, lastChangedAt: at(1), observedAt: at(2) },
      leak: { detected: true, lastDetectedAt: at(2), observedAt: at(2) },
    });
    set(3, false);
    set(4, false);
    expect(await readings()).toEqual({
      contact: { open: false, lastChangedAt: at(3), observedAt: at(4) },
      leak: { detected: false, lastDetectedAt: at(3), observedAt: at(4) },
    });
  });

  it('shares nothing between instances', async () => {
    const [a, b] = [new FakeSensorProvider(), new FakeSensorProvider()];
    a.set(FAKE_SENSOR.climate, { temperature: 5 });
    expect(
      (await stateOf(b, FAKE_SENSOR.climate)).readings.temperature!.value,
    ).toBe(23.5);
  });

  it('drifts while someone listens, but not what was set', async () => {
    jest.useFakeTimers();
    const fake = new FakeSensorProvider({ driftEveryMs: 1000 });
    const temperatures = new Set<number | undefined>();
    const motion = new Set();
    const ids = new Set();
    const stop = fake.subscribe(event => {
      const { readings: changed } = event as Extract<
        DeviceProviderEvent,
        { type: 'readings' }
      >;
      [...changed.keys()].forEach(id => ids.add(id));
      temperatures.add(changed.get('all')?.readings.temperature?.value);
      motion.add(changed.get('motion')?.readings.motion?.detected);
    });
    fake.set(FAKE_SENSOR.climate, { temperature: 19 });
    ids.clear();
    jest.advanceTimersByTime(60_000);
    expect([...ids]).toEqual([FAKE_SENSOR.all, FAKE_SENSOR.motion]);
    expect(temperatures.size).toBeGreaterThan(10);
    temperatures.delete(undefined);
    for (const value of temperatures) {
      expect(Math.abs(value! - 21)).toBeLessThanOrEqual(1.5);
    }
    expect(motion).toEqual(new Set([undefined, true, false]));
    expect(
      (await stateOf(fake, FAKE_SENSOR.climate)).readings.temperature!.value,
    ).toBe(19);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
});
