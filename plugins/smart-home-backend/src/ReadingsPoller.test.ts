import { mockServices } from '@backstage/backend-test-utils';
import {
  DeviceReadings,
  DeviceReadingsSource,
} from '@beverts312/backstage-plugin-smart-home-node';
import { ReadingsPoller } from './ReadingsPoller';

const MINUTE = 60_000;
const now = () => new Date().toISOString();
const warm = (value: number, observedAt = now()): DeviceReadings => ({
  reachable: true,
  readings: { temperature: { value, observedAt } },
});

describe('ReadingsPoller', () => {
  let states: Map<string, DeviceReadings>;
  let poller: ReadingsPoller;
  const getKnownReadings = jest.fn<
    Promise<ReadonlyMap<string, DeviceReadings>>,
    []
  >();
  const onChange = jest.fn();
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);

  function start(source: Partial<DeviceReadingsSource> = {}) {
    poller = new ReadingsPoller({
      id: 'acme',
      source: { getKnownReadings, ...source },
      logger,
      onChange,
      staleAfterMs: 60 * MINUTE,
    });
    poller.start();
    return jest.advanceTimersByTimeAsync(0);
  }
  const push = (changed: Map<string, DeviceReadings>) => poller.push(changed);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    states = new Map([
      ['a', warm(20)],
      ['b', warm(21)],
    ]);
    getKnownReadings.mockReset().mockImplementation(async () => states);
  });
  afterEach(() => {
    poller.stop();
    jest.useRealTimers();
  });

  it('polls at the interval, however often it is asked', async () => {
    await start({ pollInterval: { minutes: 5 } });
    for (let i = 0; i < 100; i++) {
      expect(poller.get('a')).toEqual(warm(20));
    }
    expect(getKnownReadings).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(5 * MINUTE - 1);
    expect(getKnownReadings).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(getKnownReadings).toHaveBeenCalledTimes(2);
  });

  it.each<[string, (is: boolean) => DeviceReadings['readings']]>([
    ['a door', open => ({ contact: { open, observedAt: now() } })],
    ['a leak', detected => ({ leak: { detected, observedAt: now() } })],
  ])('tells when %s changes, not when it is confirmed', async (_, readings) => {
    const set = (is: boolean) =>
      push(new Map([['a', { reachable: true, readings: readings(is) }]]));
    await start();
    set(false);
    onChange.mockClear();
    jest.setSystemTime(Date.now() + MINUTE);
    set(false);
    expect(onChange).not.toHaveBeenCalled();
    set(true);
    expect(onChange.mock.calls).toEqual([[['a']]]);
  });

  it('tells when a stale reading is confirmed', async () => {
    await start();
    onChange.mockClear();
    const old = states;
    await jest.advanceTimersByTimeAsync(90 * MINUTE);
    states = new Map(old).set('a', warm(20));
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(onChange.mock.calls).toEqual([[['a']]]);
  });

  it('polls every minute by default, until it is stopped', async () => {
    await start();
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(getKnownReadings).toHaveBeenCalledTimes(2);
    poller.stop();
    await jest.advanceTimersByTimeAsync(10 * MINUTE);
    expect(getKnownReadings).toHaveBeenCalledTimes(2);
    push(new Map([['a', warm(30)]]));
    expect(poller.get('a')!.readings.temperature!.value).toBe(20);
  });

  it('tells what is different, also when sensors come and go', async () => {
    await start();
    expect(onChange.mock.calls).toEqual([[['a', 'b']]]);
    states = new Map([
      ['a', warm(20.5)],
      ['c', warm(18)],
    ]);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(onChange.mock.calls[1]).toEqual([['a', 'b', 'c']]);
    expect(poller.get('b')).toBeUndefined();
  });

  it('keeps quiet about readings that are only confirmed', async () => {
    await start();
    await jest.advanceTimersByTimeAsync(MINUTE);
    states = new Map([
      ['a', warm(20)],
      ['b', warm(21)],
    ]);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(poller.get('a')).toEqual(states.get('a'));
  });

  it('notices changes to objects that the provider keeps', async () => {
    await start();
    states.get('a')!.readings.temperature!.value = 25;
    expect(poller.get('a')!.readings.temperature!.value).toBe(20);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(poller.get('a')!.readings.temperature!.value).toBe(25);
    expect(onChange).toHaveBeenLastCalledWith(['a']);
  });

  it('takes what is pushed, without asking', async () => {
    await start();
    push(new Map([['a', warm(23)]]));
    expect(poller.get('a')).toEqual(warm(23));
    expect(poller.get('b')).toEqual(warm(21));
    expect(onChange).toHaveBeenLastCalledWith(['a']);
    expect(getKnownReadings).toHaveBeenCalledTimes(1);
  });

  it('prefers what was pushed during a poll to its answer', async () => {
    let answer!: (states: ReadonlyMap<string, DeviceReadings>) => void;
    getKnownReadings.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await start();
    push(new Map([['a', warm(23)]]));
    expect(poller.get('a')).toEqual(warm(23));
    answer(states);
    await jest.advanceTimersByTimeAsync(0);
    expect(poller.get('a')!.readings.temperature!.value).toBe(23);
    expect(poller.get('b')!.readings.temperature!.value).toBe(21);
    // Only that one, as the next poll is newer.
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(poller.get('a')!.readings.temperature!.value).toBe(20);
  });

  it('keeps the last readings of a provider that fails, as unreachable', async () => {
    await start();
    getKnownReadings.mockRejectedValueOnce(new Error('down'));
    getKnownReadings.mockImplementationOnce(() => {
      throw new Error('still down');
    });
    await jest.advanceTimersByTimeAsync(2 * MINUTE);
    expect(poller.get('a')).toMatchObject({
      reachable: false,
      readings: { temperature: { value: 20 } },
    });
    expect(onChange.mock.calls.slice(1)).toEqual([[['a', 'b']]]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(poller.get('a')!.reachable).toBe(true);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('does not wait forever, and knows nothing until there is an answer', async () => {
    getKnownReadings.mockReturnValueOnce(new Promise(() => {}));
    await start();
    expect(poller.get('a')).toEqual({ reachable: false, readings: {} });
    await jest.advanceTimersByTimeAsync(MINUTE / 2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(poller.get('a')).toEqual({ reachable: false, readings: {} });
    await jest.advanceTimersByTimeAsync(MINUTE / 2);
    expect(poller.get('a')!.reachable).toBe(true);
    expect(poller.get('x')).toBeUndefined();
  });
});
