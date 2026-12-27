import { HueStateChange } from '@beverts312/backstage-plugin-hue-common';
import { CommandQueue, TooManyRequestsError } from './CommandQueue';

const LIMITS = {
  commandIntervalMs: 100,
  groupIntervalMs: 1000,
  retryMs: 1000,
  maxAttempts: 3,
};

describe('CommandQueue', () => {
  let queue: CommandQueue;
  let sent: Array<{ at: number; key: string; change: HueStateChange }>;
  let failures: Error[];
  let start: number;

  beforeEach(() => {
    jest.useFakeTimers();
    queue = new CommandQueue(LIMITS);
    sent = [];
    failures = [];
    start = performance.now();
  });
  afterEach(() => {
    queue.stop();
    jest.useRealTimers();
  });

  const push = (key: string, change: HueStateChange, group = false) =>
    queue.push({
      key,
      group,
      change,
      send: async merged => {
        sent.push({
          at: Math.round(performance.now() - start),
          key,
          change: merged,
        });
        const failure = failures.shift();
        if (failure) {
          throw failure;
        }
      },
    });

  it('spaces commands, and group commands more', async () => {
    const all = Promise.all([
      push('room-1', { on: true }, true),
      push('a', { on: true }),
      push('room-2', { on: true }, true),
      push('b', { on: true }),
    ]);
    await jest.advanceTimersByTimeAsync(3000);
    await all;
    expect(sent.map(({ key, at }) => [key, at])).toEqual([
      ['room-1', 0],
      ['a', 100],
      ['room-2', 1000],
      ['b', 1100],
    ]);
  });

  it('sends only the latest value of a waiting change', async () => {
    const all = Promise.all([
      push('a', { on: true, brightness: 1 }),
      push('a', { on: true, brightness: 2, color: '#ff0000' }),
      push('a', { on: true, brightness: 3 }),
      push('a', { on: true, temperature: 2700 }),
    ]);
    await jest.advanceTimersByTimeAsync(1000);
    await all;
    expect(sent.map(s => s.change)).toEqual([
      { on: true, brightness: 1 },
      { on: true, brightness: 3, temperature: 2700 },
    ]);
  });

  it('turns off without what was waiting', async () => {
    const all = Promise.all([
      push('x', { on: true }),
      push('a', { on: true, brightness: 2 }),
      push('a', { on: false }),
    ]);
    await jest.advanceTimersByTimeAsync(1000);
    await all;
    expect(sent[1].change).toEqual({ on: false });
  });

  it('keeps the order in which changes were last asked for', async () => {
    const all = Promise.all([
      push('x', { on: true }),
      push('lamp', { on: false }),
      push('room', { on: false }, true),
      push('lamp', { on: true }),
    ]);
    await jest.advanceTimersByTimeAsync(3000);
    await all;
    expect(sent.map(s => s.key)).toEqual(['x', 'room', 'lamp']);
  });

  it('waits longer and longer when the bridge has too many requests', async () => {
    failures = [new TooManyRequestsError(), new TooManyRequestsError()];
    const result = push('a', { on: true });
    await jest.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toBeUndefined();
    expect(sent.map(s => s.at)).toEqual([0, 1000, 3000]);
  });

  it('merges a refused change into a newer one', async () => {
    failures = [new TooManyRequestsError()];
    const all = Promise.all([
      push('a', { on: true, brightness: 10 }),
      push('a', { on: true, color: '#ff0000' }),
    ]);
    await jest.advanceTimersByTimeAsync(5000);
    await all;
    expect(sent.map(s => s.change)).toEqual([
      { on: true, brightness: 10 },
      { on: true, brightness: 10, color: '#ff0000' },
    ]);
  });

  it('gives up in the end, and goes on with the next', async () => {
    failures = [1, 2, 3].map(() => new TooManyRequestsError('too many'));
    const result = push('a', { on: true }).catch(error => error);
    const next = push('b', { on: true });
    await jest.advanceTimersByTimeAsync(20_000);
    await expect(result).resolves.toBeInstanceOf(TooManyRequestsError);
    await expect(next).resolves.toBeUndefined();
    expect(sent.map(s => s.key)).toEqual(['a', 'a', 'a', 'b']);
  });

  it('does not send other failures again', async () => {
    failures = [new Error('nope')];
    await expect(push('a', { on: true })).rejects.toThrow('nope');
    expect(sent).toHaveLength(1);
  });

  it('rejects what is waiting when stopped', async () => {
    const first = push('a', { on: true });
    const second = push('b', { on: true }).catch(error => error.message);
    queue.stop();
    await first;
    await expect(second).resolves.toContain('stopped');
    await expect(push('c', { on: true })).rejects.toThrow('stopped');
  });
});
