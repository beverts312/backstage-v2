import {
  NestState,
  NestStateChange,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import {
  CHANGE_DELAY_MS,
  SETTLE_MS,
  ThermostatSnapshot,
  ThermostatStore,
} from './ThermostatStore';

const hall = (state: Partial<NestState> = {}): NestThermostatWithState => ({
  type: 'thermostat',
  deviceId: 'a',
  name: 'Hall',
  scale: 'celsius',
  modes: ['heat', 'cool', 'off'],
  eco: true,
  limits: { minCelsius: 10, maxCelsius: 30 },
  state: { reachable: true, mode: 'heat', heatCelsius: 20, ...state },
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

const flush = () => jest.advanceTimersByTimeAsync(0);
const pass = (ms = CHANGE_DELAY_MS) => jest.advanceTimersByTimeAsync(ms);

describe('ThermostatStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function loaded() {
    type Pending = ReturnType<typeof deferred<NestThermostatWithState>>;
    const gets: Pending[] = [];
    const changes: Pending[] = [];
    const add = (list: Pending[]) => {
      const next: Pending = deferred();
      list.push(next);
      return next.promise;
    };
    const client = {
      load: jest.fn(() => add(gets)),
      change: jest.fn((_: NestStateChange) => add(changes)),
    };
    let shown: ThermostatSnapshot = {};
    const onUpdate = jest.fn((snapshot: ThermostatSnapshot) => {
      shown = snapshot;
    });
    const store = new ThermostatStore(client, onUpdate);
    store.load();
    gets[0].resolve(hall());
    await flush();
    return {
      changes,
      gets,
      onUpdate,
      store,
      sent: () => client.change.mock.calls.map(([change]) => change),
      shown: () => shown,
      heat: () => shown.thermostat?.state.heatCelsius,
    };
  }

  it('shows quick clicks at once, and sends one command with the last', async () => {
    const { store, sent, heat, changes } = await loaded();
    for (const heatCelsius of [20.5, 21, 21.5, 22]) {
      store.change({ heatCelsius });
      expect(heat()).toBe(heatCelsius);
      await pass(300);
    }
    expect(sent()).toEqual([]);
    await pass();
    expect(sent()).toEqual([{ heatCelsius: 22 }]);
    changes[0].resolve(hall({ heatCelsius: 22 }));
    await flush();
    expect(heat()).toBe(22);
  });

  it('sends what was clicked meanwhile after it, once', async () => {
    const { store, sent, heat, changes } = await loaded();
    store.change({ heatCelsius: 21 });
    await pass();
    store.change({ heatCelsius: 22 });
    store.change({ heatCelsius: 23 });
    changes[0].resolve(hall({ heatCelsius: 21 }));
    await flush();
    expect(heat()).toBe(23);
    expect(sent()).toHaveLength(1);
    await pass();
    expect(sent()).toEqual([{ heatCelsius: 21 }, { heatCelsius: 23 }]);
  });

  it('waits for a slow command before it sends the next', async () => {
    const { store, sent, changes } = await loaded();
    store.change({ heatCelsius: 21 });
    await pass();
    store.change({ heatCelsius: 22 });
    await pass(5_000);
    expect(sent()).toHaveLength(1);
    changes[0].resolve(hall({ heatCelsius: 21 }));
    await flush();
    expect(sent()).toHaveLength(2);
  });

  it('undoes a failed change and what came after, and asks again', async () => {
    const { store, sent, heat, shown, changes, gets } = await loaded();
    store.change({ heatCelsius: 21 });
    await pass();
    store.change({ heatCelsius: 22 });
    changes[0].reject(new Error('no'));
    await flush();
    expect(heat()).toBe(20);
    expect(shown().changeError?.message).toBe('no');
    // Part of it can have worked.
    gets[1].resolve(hall({ heatCelsius: 19 }));
    await pass(5_000);
    expect(heat()).toBe(19);
    expect(shown().changeError?.message).toBe('no');
    expect(sent()).toHaveLength(1);
    store.change({ heatCelsius: 20 });
    expect(shown().changeError).toBeUndefined();
  });

  it('gets the temperature of a new mode once it is known', async () => {
    const { store, heat, shown, changes, gets } = await loaded();
    store.change({ heatCelsius: 21 });
    store.change({ mode: 'cool' });
    expect(shown().thermostat!.state).toEqual({
      reachable: true,
      mode: 'cool',
    });
    await pass();
    changes[0].resolve(hall({ mode: 'cool', heatCelsius: undefined }));
    await pass(SETTLE_MS);
    gets[1].resolve(
      hall({ mode: 'cool', heatCelsius: undefined, coolCelsius: 25 }),
    );
    await flush();
    expect(heat()).toBeUndefined();
    expect(shown().thermostat!.state.coolCelsius).toBe(25);
  });

  it('ignores a state from before a change', async () => {
    const { store, heat, changes, gets } = await loaded();
    store.load();
    store.change({ heatCelsius: 21 });
    gets[1].resolve(hall());
    await flush();
    expect(heat()).toBe(21);
    await pass();
    changes[0].resolve(hall({ heatCelsius: 21 }));
    await flush();
    expect(gets).toHaveLength(3);
    gets[2].resolve(hall({ heatCelsius: 21 }));
    await flush();
    expect(heat()).toBe(21);
  });

  it('gives load errors, and recovers', async () => {
    const { store, shown, gets } = await loaded();
    store.load();
    gets[1].reject(new Error('offline'));
    await flush();
    expect(shown()).toEqual({ loadError: new Error('offline') });
    store.load();
    gets[2].resolve(hall());
    await flush();
    expect(shown()).toEqual({ thermostat: hall() });
  });

  it('sends a change that waits when it is stopped, and says nothing', async () => {
    const { store, sent, onUpdate, changes, gets } = await loaded();
    store.change({ heatCelsius: 21 });
    onUpdate.mockClear();
    store.stop();
    expect(sent()).toEqual([{ heatCelsius: 21 }]);
    changes[0].resolve(hall({ heatCelsius: undefined }));
    await pass(10_000);
    expect(sent()).toHaveLength(1);
    expect(gets).toHaveLength(1);
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
