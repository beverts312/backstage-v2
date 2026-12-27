import { HueResourceWithState } from '@beverts312/backstage-plugin-hue-common';
import {
  applyChange,
  HueTargetSnapshot,
  HueTargetStore,
  mergeChanges,
} from './HueTargetStore';

const target = { bridge: 'home', resourceId: 'lamp' };
const lamp = (brightness: number, on = true): HueResourceWithState => ({
  ...target,
  type: 'light',
  name: 'Lamp',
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

function setup() {
  const gets: ReturnType<typeof deferred<HueResourceWithState>>[] = [];
  const changes: ReturnType<typeof deferred<HueResourceWithState>>[] = [];
  const api = {
    getResource: jest.fn(() => {
      gets.push(deferred());
      return gets[gets.length - 1].promise;
    }),
    changeState: jest.fn((_target: object, _change: object) => {
      changes.push(deferred());
      return changes[changes.length - 1].promise;
    }),
  };
  let shown: HueTargetSnapshot = {};
  const onUpdate = jest.fn((snapshot: HueTargetSnapshot) => {
    shown = snapshot;
  });
  const store = new HueTargetStore(api, target, onUpdate);
  const sent = () => api.changeState.mock.calls.map(([, change]) => change);
  return {
    api,
    gets,
    changes,
    store,
    sent,
    onUpdate,
    shown: () => shown,
    brightness: () => shown.resource?.state?.brightness,
  };
}

const flush = () => jest.advanceTimersByTimeAsync(0);

describe('mergeChanges', () => {
  it.each([
    [{ brightness: 1 }, { brightness: 2 }, { brightness: 2 }],
    [
      { brightness: 1 },
      { color: '#ff0000' },
      { brightness: 1, color: '#ff0000' },
    ],
    [{ color: '#ff0000' }, { temperature: 2700 }, { temperature: 2700 }],
    [{ temperature: 2700 }, { color: '#ff0000' }, { color: '#ff0000' }],
    [{ brightness: 1 }, { on: false }, { on: false }],
    [{ on: false }, { brightness: 1 }, { on: true, brightness: 1 }],
    [{ on: false }, { on: true }, { on: true }],
  ])('merges %j and %j', (first, second, merged) => {
    expect(mergeChanges(first, second)).toEqual(merged);
  });
});

describe('applyChange', () => {
  const state = { on: false, brightness: 5, color: '#ff0000', reachable: true };
  it('turns the light on for any other change', () => {
    expect(applyChange(state, { temperature: 2700 })).toEqual({
      on: true,
      brightness: 5,
      temperature: 2700,
      reachable: true,
    });
  });
  it('remembers the rest when turned off', () => {
    expect(applyChange({ ...state, on: true }, { on: false })).toEqual(state);
  });
});

describe('HueTargetStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function loaded() {
    const context = setup();
    context.store.load();
    context.gets[0].resolve(lamp(50));
    await flush();
    expect(context.brightness()).toBe(50);
    return context;
  }

  it('shows a change at once, then what the bridge says', async () => {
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
    // Not back to 49, though that is what the bridge said.
    expect(brightness()).toBe(30);
    expect(sent()).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(100);
    expect(sent()).toEqual([{ brightness: 49 }, { brightness: 30 }]);
    changes[1].resolve(lamp(30));
    await flush();
    expect(brightness()).toBe(30);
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
    expect(shown().resource).toBeUndefined();
    store.load();
    gets[2].resolve(lamp(3));
    await flush();
    expect(shown().loadError).toBeUndefined();
    expect(shown().resource).toEqual(lamp(3));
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
