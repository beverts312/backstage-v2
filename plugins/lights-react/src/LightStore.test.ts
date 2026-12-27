import {
  LightStateChange,
  LightWithState,
} from '@beverts312/backstage-plugin-lights-common';
import { LightSnapshot, LightStore } from './LightStore';

const lamp = (brightness: number, on = true): LightWithState => ({
  capabilities: { brightness: true, color: true },
  state: { on, brightness, reachable: true },
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(changeIntervalMs?: number) {
  const gets: ReturnType<typeof deferred<LightWithState>>[] = [];
  const changes: ReturnType<typeof deferred<LightWithState>>[] = [];
  const client = {
    load: jest.fn(() => {
      gets.push(deferred());
      return gets[gets.length - 1].promise;
    }),
    change: jest.fn((_change: LightStateChange) => {
      changes.push(deferred());
      return changes[changes.length - 1].promise;
    }),
  };
  let shown: LightSnapshot = {};
  const onUpdate = jest.fn((snapshot: LightSnapshot) => {
    shown = snapshot;
  });
  const store = new LightStore(client, onUpdate, undefined, changeIntervalMs);
  const sent = () => client.change.mock.calls.map(([change]) => change);
  return {
    gets,
    changes,
    store,
    sent,
    onUpdate,
    shown: () => shown,
    brightness: () => shown.light?.state?.brightness,
  };
}

const flush = () => jest.advanceTimersByTimeAsync(0);

describe('LightStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function loaded(changeIntervalMs?: number) {
    const context = setup(changeIntervalMs);
    context.store.load();
    context.gets[0].resolve(lamp(50));
    await flush();
    expect(context.brightness()).toBe(50);
    return context;
  }

  it('shows a change at once, then what the light says', async () => {
    const { store, changes, brightness } = await loaded();
    store.change({ brightness: 20 });
    expect(brightness()).toBe(20);
    changes[0].resolve(lamp(21));
    await flush();
    expect(brightness()).toBe(21);
  });

  it('sends a few changes of a drag, one at a time, ending with the last', async () => {
    const { store, changes, sent, brightness } = await loaded();
    for (let value = 49; value >= 30; value--) {
      store.change({ brightness: value });
    }
    expect(sent()).toEqual([{ brightness: 49 }]);
    changes[0].resolve(lamp(49));
    await flush();
    // Not back to 49, though that is what the light said.
    expect(brightness()).toBe(30);
    expect(sent()).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(100);
    expect(sent()).toEqual([{ brightness: 49 }, { brightness: 30 }]);
    changes[1].resolve(lamp(30));
    await flush();
    expect(brightness()).toBe(30);
  });

  it('can wait longer between changes', async () => {
    const { store, changes, sent } = await loaded(500);
    store.change({ brightness: 40 });
    store.change({ brightness: 30 });
    changes[0].resolve(lamp(40));
    await jest.advanceTimersByTimeAsync(499);
    expect(sent()).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(sent()).toEqual([{ brightness: 40 }, { brightness: 30 }]);
  });

  it('also waits when a light answers before the next change', async () => {
    const { store, changes, sent, brightness } = await loaded();
    store.change({ brightness: 40 });
    changes[0].resolve(lamp(40));
    await flush();
    store.change({ brightness: 39 });
    await jest.advanceTimersByTimeAsync(50);
    store.change({ brightness: 38 });
    expect(brightness()).toBe(38);
    expect(sent()).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(50);
    expect(sent()).toEqual([{ brightness: 40 }, { brightness: 38 }]);
  });

  it('rolls back a failed change, and what came after it', async () => {
    const { store, changes, gets, sent, shown, brightness } = await loaded();
    store.change({ brightness: 20 });
    store.change({ brightness: 10 });
    changes[0].reject(new Error('no'));
    await flush();
    expect(brightness()).toBe(50);
    expect(shown().changeError?.message).toBe('no');
    expect(sent()).toHaveLength(1);
    // It asks for the state again, in case something did change.
    gets[1].resolve(lamp(45));
    await flush();
    expect(brightness()).toBe(45);
    expect(shown().changeError?.message).toBe('no');
    store.change({ on: false });
    expect(shown().changeError).toBeUndefined();
  });

  it('ignores a state from before a change', async () => {
    const { store, changes, gets, brightness } = await loaded();
    store.load();
    store.change({ brightness: 20 });
    gets[1].resolve(lamp(50));
    await flush();
    expect(brightness()).toBe(20);
    changes[0].resolve(lamp(20));
    await flush();
    gets[2].resolve(lamp(20));
    await flush();
    expect(brightness()).toBe(20);
    expect(gets).toHaveLength(3);
  });

  it('waits for a change before it loads', async () => {
    const { store, changes, gets } = await loaded();
    store.change({ brightness: 20 });
    store.load();
    expect(gets).toHaveLength(1);
    changes[0].resolve(lamp(20));
    await flush();
    expect(gets).toHaveLength(2);
  });

  it('loads again if asked while loading, but only once', async () => {
    const { store, gets, brightness } = await loaded();
    store.load();
    store.load();
    store.load();
    gets[1].resolve(lamp(1));
    await flush();
    gets[2].resolve(lamp(2));
    await flush();
    expect(brightness()).toBe(2);
    expect(gets).toHaveLength(3);
  });

  it('gives load errors, and recovers', async () => {
    const { store, gets, shown } = await loaded();
    store.load();
    gets[1].reject(new Error('offline'));
    await flush();
    expect(shown()).toMatchObject({ loadError: { message: 'offline' } });
    expect(shown().light).toBeUndefined();
    store.load();
    gets[2].resolve(lamp(3));
    await flush();
    expect(shown().loadError).toBeUndefined();
    expect(shown().light).toEqual(lamp(3));
  });

  it('says nothing once stopped', async () => {
    const { store, gets, onUpdate } = await loaded();
    onUpdate.mockClear();
    store.load();
    store.stop();
    gets[1].resolve(lamp(1));
    await flush();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
