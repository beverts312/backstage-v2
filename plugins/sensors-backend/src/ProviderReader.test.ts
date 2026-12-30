import { mockServices } from '@backstage/backend-test-utils';
import { SensorState } from '@beverts312/backstage-plugin-sensors-common';
import {
  SensorProvider,
  SensorStates,
} from '@beverts312/backstage-plugin-sensors-node';
import { ProviderReader } from './ProviderReader';

const MINUTE = 60_000;
const now = () => new Date().toISOString();
const warm = (value: number, observedAt = now()): SensorState => ({
  reachable: true,
  readings: { temperature: { value, observedAt } },
});

describe('ProviderReader', () => {
  let states: Map<string, SensorState>;
  let push: (changed: SensorStates) => void;
  let reader: ProviderReader;
  const getStates = jest.fn<Promise<SensorStates>, []>();
  const onChange = jest.fn();
  const unsubscribe = jest.fn();
  const logger = mockServices.logger.mock();
  logger.child.mockReturnValue(logger);

  function start(provider: Partial<SensorProvider> = {}) {
    reader = new ProviderReader(
      { id: 'acme', getStates, ...provider },
      { logger, onChange, staleAfterMs: 60 * MINUTE },
    );
    reader.start();
    return jest.advanceTimersByTimeAsync(0);
  }
  const subscribe: SensorProvider['subscribe'] = listener => {
    push = listener;
    return unsubscribe;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    states = new Map([
      ['a', warm(20)],
      ['b', warm(21)],
    ]);
    getStates.mockReset().mockImplementation(async () => states);
  });
  afterEach(() => {
    reader.stop();
    jest.useRealTimers();
  });

  it('polls at the interval, however often it is asked', async () => {
    await start({ pollInterval: { minutes: 5 } });
    for (let i = 0; i < 100; i++) {
      expect(reader.get('a')).toEqual(warm(20));
    }
    expect(getStates).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(5 * MINUTE - 1);
    expect(getStates).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(getStates).toHaveBeenCalledTimes(2);
  });

  it.each<[string, (is: boolean) => SensorState['readings']]>([
    ['a door', open => ({ contact: { open, observedAt: now() } })],
    ['a leak', detected => ({ leak: { detected, observedAt: now() } })],
  ])('tells when %s changes, not when it is confirmed', async (_, readings) => {
    const set = (is: boolean) =>
      push(new Map([['a', { reachable: true, readings: readings(is) }]]));
    await start({ subscribe });
    set(false);
    onChange.mockClear();
    jest.setSystemTime(Date.now() + MINUTE);
    set(false);
    expect(onChange).not.toHaveBeenCalled();
    set(true);
    expect(onChange.mock.calls).toEqual([[['a']]]);
  });

  it('polls every minute by default, until it is stopped', async () => {
    await start({ subscribe });
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(getStates).toHaveBeenCalledTimes(2);
    reader.stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(10 * MINUTE);
    expect(getStates).toHaveBeenCalledTimes(2);
    push(new Map([['a', warm(30)]]));
    expect(reader.get('a')!.readings.temperature!.value).toBe(20);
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
    expect(reader.get('b')).toBeUndefined();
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
    expect(reader.get('a')).toEqual(states.get('a'));
  });

  it('tells when a stale reading is confirmed', async () => {
    await start();
    await jest.advanceTimersByTimeAsync(90 * MINUTE);
    states = new Map(states).set('a', warm(20));
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(onChange.mock.calls.slice(1)).toEqual([[['a']]]);
  });

  it('notices changes to objects that the provider keeps', async () => {
    await start();
    states.get('a')!.readings.temperature!.value = 25;
    expect(reader.get('a')!.readings.temperature!.value).toBe(20);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(reader.get('a')!.readings.temperature!.value).toBe(25);
    expect(onChange).toHaveBeenLastCalledWith(['a']);
  });

  it('takes what is pushed, without asking', async () => {
    await start({ subscribe });
    push(new Map([['a', warm(23)]]));
    expect(reader.get('a')).toEqual(warm(23));
    expect(reader.get('b')).toEqual(warm(21));
    expect(onChange).toHaveBeenLastCalledWith(['a']);
    expect(getStates).toHaveBeenCalledTimes(1);
  });

  it('prefers what was pushed during a poll to its answer', async () => {
    let answer!: (states: SensorStates) => void;
    getStates.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await start({ subscribe });
    push(new Map([['a', warm(23)]]));
    expect(reader.get('a')).toEqual(warm(23));
    answer(states);
    await jest.advanceTimersByTimeAsync(0);
    expect(reader.get('a')!.readings.temperature!.value).toBe(23);
    expect(reader.get('b')!.readings.temperature!.value).toBe(21);
    // Only that one, as the next poll is newer.
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(reader.get('a')!.readings.temperature!.value).toBe(20);
  });

  it('keeps the last readings of a provider that fails, as unreachable', async () => {
    await start();
    getStates.mockRejectedValueOnce(new Error('down'));
    getStates.mockImplementationOnce(() => {
      throw new Error('still down');
    });
    await jest.advanceTimersByTimeAsync(2 * MINUTE);
    expect(reader.get('a')).toMatchObject({
      reachable: false,
      readings: { temperature: { value: 20 } },
    });
    expect(onChange.mock.calls.slice(1)).toEqual([[['a', 'b']]]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(reader.get('a')!.reachable).toBe(true);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('does not wait forever, and knows nothing until there is an answer', async () => {
    getStates.mockReturnValueOnce(new Promise(() => {}));
    await start();
    expect(reader.get('a')).toEqual({ reachable: false, readings: {} });
    await jest.advanceTimersByTimeAsync(MINUTE / 2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(reader.get('a')).toEqual({ reachable: false, readings: {} });
    await jest.advanceTimersByTimeAsync(MINUTE / 2);
    expect(reader.get('a')!.reachable).toBe(true);
    expect(reader.get('x')).toBeUndefined();
  });

  it('goes on polling if subscribing, a push or an answer is wrong', async () => {
    getStates.mockResolvedValueOnce(undefined as any);
    await start({
      subscribe: listener => {
        listener(new Map([['a', undefined as any]]));
        throw new Error('no socket');
      },
    });
    expect(logger.warn).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(MINUTE);
    expect(reader.get('a')!.reachable).toBe(true);
  });
});
