import { ResponseError } from '@backstage/errors';
import {
  DeviceChange,
  DeviceItem,
  DeviceState,
  ThermostatState,
} from '@beverts312/backstage-plugin-smart-home-common';
import { ChangePaces, DeviceSnapshot, DeviceStore } from './DeviceStore';

const entityRef = 'device:default/a';
const item = (state: Partial<DeviceState>): DeviceItem => ({
  entityRef,
  capabilities: {},
  state: { reachable: true, ...state },
});
const lamp = (brightness: number) => item({ light: { on: true, brightness } });
const light = (brightness: number) => ({ light: { brightness } });
const hall = (state: Partial<ThermostatState> = {}) =>
  item({ thermostat: { mode: 'heat', heatCelsius: 20, ...state } });
const heat = (heatCelsius: number) => ({ thermostat: { heatCelsius } });
const strip = (...on: boolean[]) =>
  item({
    switch: {
      on: on.includes(true),
      protected: false,
      outlets: on.map((isOn, i) => ({
        outlet: i + 1,
        name: `${i + 1}`,
        on: isOn,
        protected: false,
      })),
    },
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

const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const flush = () => pass(0);

/** A store that has loaded a device, and requests whose answers the test gives. */
async function loaded(device: DeviceItem, paces?: ChangePaces) {
  type Pending = ReturnType<typeof deferred<DeviceItem>>;
  const gets: Pending[] = [];
  const changes: Pending[] = [];
  const add = (list: Pending[]) => {
    const next: Pending = deferred();
    list.push(next);
    return next.promise;
  };
  const client = {
    load: jest.fn(() => add(gets)),
    change: jest.fn((_: DeviceChange) => add(changes)),
  };
  let shown: DeviceSnapshot = {};
  const onUpdate = jest.fn((snapshot: DeviceSnapshot) => {
    shown = snapshot;
  });
  const store = new DeviceStore(client, onUpdate, undefined, paces);
  store.load();
  gets[0].resolve(device);
  await flush();
  const state = () => shown.device?.state;
  return {
    changes,
    gets,
    onUpdate,
    store,
    shown: () => shown,
    state,
    sent: () => client.change.mock.calls.map(([change]) => change),
    brightness: () => state()?.light?.brightness,
    heat: () => state()?.thermostat?.heatCelsius,
    outlets: () => state()?.switch?.outlets?.map(({ on }) => on),
  };
}

describe('DeviceStore', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  describe('with a light', () => {
    it('shows a change at once, then what the light says', async () => {
      const { store, changes, brightness } = await loaded(lamp(50));
      store.change(light(20));
      expect(brightness()).toBe(20);
      changes[0].resolve(lamp(21));
      await flush();
      expect(brightness()).toBe(21);
    });

    it('sends a few changes of a drag, one at a time, ending with the last', async () => {
      const { store, changes, sent, brightness } = await loaded(lamp(50));
      for (let value = 49; value >= 30; value--) {
        store.change(light(value));
      }
      expect(sent()).toEqual([light(49)]);
      changes[0].resolve(lamp(49));
      await flush();
      // Not back to 49, though that is what the light said.
      expect(brightness()).toBe(30);
      expect(sent()).toHaveLength(1);
      await pass(100);
      expect(sent()).toEqual([light(49), light(30)]);
      changes[1].resolve(lamp(30));
      await flush();
      expect(brightness()).toBe(30);
    });

    it('merges what is set while it is dragged', async () => {
      const { store, changes, sent, state } = await loaded(lamp(60));
      store.change(light(10));
      store.change({ light: { on: false } });
      store.change(light(20));
      store.change(light(30));
      expect(state()?.light).toEqual({ on: true, brightness: 30 });
      changes[0].resolve(lamp(10));
      await pass(100);
      expect(sent()).toEqual([
        light(10),
        { light: { on: true, brightness: 30 } },
      ]);
    });

    it('can wait longer between changes', async () => {
      const { store, changes, sent } = await loaded(lamp(50), {
        light: { intervalMs: 500 },
      });
      store.change(light(40));
      store.change(light(30));
      changes[0].resolve(lamp(40));
      await pass(499);
      expect(sent()).toHaveLength(1);
      await pass(1);
      expect(sent()).toEqual([light(40), light(30)]);
    });

    it('also waits when a light answers before the next change', async () => {
      const { store, changes, sent, brightness } = await loaded(lamp(50));
      store.change(light(40));
      changes[0].resolve(lamp(40));
      await flush();
      store.change(light(39));
      await pass(50);
      store.change(light(38));
      expect(brightness()).toBe(38);
      expect(sent()).toHaveLength(1);
      await pass(50);
      expect(sent()).toEqual([light(40), light(38)]);
    });

    it('rolls back a failed change, and what came after it', async () => {
      const { store, changes, gets, sent, shown, brightness } = await loaded(
        lamp(50),
      );
      store.change(light(20));
      store.change(light(10));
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
      store.change({ light: { on: false } });
      expect(shown().changeError).toBeUndefined();
    });

    it('ignores a state from before a change', async () => {
      const { store, changes, gets, brightness } = await loaded(lamp(50));
      store.load();
      store.change(light(20));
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
      const { store, changes, gets } = await loaded(lamp(50));
      store.change(light(20));
      store.load();
      expect(gets).toHaveLength(1);
      changes[0].resolve(lamp(20));
      await flush();
      expect(gets).toHaveLength(2);
    });

    it('loads again if asked while loading, but only once', async () => {
      const { store, gets, brightness } = await loaded(lamp(50));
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
      const { store, gets, shown } = await loaded(lamp(50));
      store.load();
      gets[1].reject(new Error('offline'));
      await flush();
      expect(shown()).toEqual({ loadError: new Error('offline') });
      store.load();
      gets[2].resolve(lamp(3));
      await flush();
      expect(shown()).toEqual({ device: lamp(3) });
    });

    it('says nothing once stopped, but still sends the last of a drag', async () => {
      const { store, changes, gets, onUpdate, sent } = await loaded(lamp(50));
      store.change(light(20));
      store.change(light(10));
      onUpdate.mockClear();
      store.load();
      store.stop();
      changes[0].resolve(lamp(20));
      await pass(100);
      expect(sent()).toEqual([light(20), light(10)]);
      changes[1].resolve(lamp(10));
      await pass(10_000);
      expect(gets).toHaveLength(1);
      expect(onUpdate).not.toHaveBeenCalled();
    });
  });

  describe('with a thermostat', () => {
    it('shows quick clicks at once, and sends one command with the last', async () => {
      const context = await loaded(hall());
      for (const value of [20.5, 21, 21.5, 22]) {
        context.store.change(heat(value));
        expect(context.heat()).toBe(value);
        await pass(300);
      }
      expect(context.sent()).toEqual([]);
      await pass(1_000);
      expect(context.sent()).toEqual([heat(22)]);
      context.changes[0].resolve(hall({ heatCelsius: 22 }));
      await flush();
      expect(context.heat()).toBe(22);
    });

    it('sends what was clicked meanwhile after it, once', async () => {
      const context = await loaded(hall());
      context.store.change(heat(21));
      await pass(1_000);
      context.store.change(heat(22));
      context.store.change(heat(23));
      context.changes[0].resolve(hall({ heatCelsius: 21 }));
      await flush();
      expect(context.heat()).toBe(23);
      expect(context.sent()).toHaveLength(1);
      await pass(1_000);
      expect(context.sent()).toEqual([heat(21), heat(23)]);
    });

    it('waits for a slow command before it sends the next', async () => {
      const { store, sent, changes } = await loaded(hall());
      store.change(heat(21));
      await pass(1_000);
      store.change(heat(22));
      await pass(5_000);
      expect(sent()).toHaveLength(1);
      changes[0].resolve(hall({ heatCelsius: 21 }));
      await flush();
      expect(sent()).toHaveLength(2);
    });

    it('undoes a failed change and what came after, and asks again', async () => {
      const context = await loaded(hall());
      context.store.change(heat(21));
      await pass(1_000);
      context.store.change(heat(22));
      context.changes[0].reject(new Error('no'));
      await flush();
      expect(context.heat()).toBe(20);
      expect(context.shown().changeError?.message).toBe('no');
      // Part of it can have worked.
      context.gets[1].resolve(hall({ heatCelsius: 19 }));
      await pass(5_000);
      expect(context.heat()).toBe(19);
      expect(context.shown().changeError?.message).toBe('no');
      expect(context.sent()).toHaveLength(1);
      context.store.change(heat(20));
      expect(context.shown().changeError).toBeUndefined();
    });

    it('gets the temperature of a new mode once it is known', async () => {
      const { store, state, changes, gets } = await loaded(hall());
      store.change(heat(21));
      store.change({ thermostat: { mode: 'cool' } });
      expect(state()?.thermostat).toEqual({ mode: 'cool' });
      await pass(1_000);
      changes[0].resolve(hall({ mode: 'cool', heatCelsius: undefined }));
      await pass(4_000);
      const cool = { mode: 'cool', coolCelsius: 25 } as const;
      gets[1].resolve(item({ thermostat: cool }));
      await flush();
      expect(state()?.thermostat).toEqual(cool);
    });

    it('ignores a state from before a change that waits', async () => {
      const context = await loaded(hall());
      context.store.load();
      context.store.change(heat(21));
      context.gets[1].resolve(hall());
      await flush();
      expect(context.heat()).toBe(21);
      await pass(1_000);
      context.changes[0].resolve(hall({ heatCelsius: 21 }));
      await flush();
      expect(context.gets).toHaveLength(3);
    });

    it('sends a change that waits when it is stopped, and says nothing', async () => {
      const { store, sent, onUpdate, changes, gets } = await loaded(hall());
      store.change(heat(21));
      onUpdate.mockClear();
      store.stop();
      expect(sent()).toEqual([heat(21)]);
      changes[0].resolve(hall({ heatCelsius: undefined }));
      await pass(10_000);
      expect(sent()).toHaveLength(1);
      expect(gets).toHaveLength(1);
      expect(onUpdate).not.toHaveBeenCalled();
    });
  });

  describe('with several outlets', () => {
    const turnOn = (outlet?: number) => ({ switch: { on: true, outlet } });

    it('keeps changes to other outlets, also when one fails', async () => {
      const { store, sent, changes, gets, outlets, shown } = await loaded(
        strip(false, false),
      );
      store.change(turnOn(1));
      store.change(turnOn(2));
      expect(outlets()).toEqual([true, true]);
      changes[0].reject(new Error('no'));
      await flush();
      expect(outlets()).toEqual([false, true]);
      expect(shown().changeError?.message).toBe('no');
      await pass(100);
      changes[1].resolve(strip(false, true));
      await flush();
      gets[1].resolve(strip(false, true));
      await flush();
      expect(sent()).toEqual([turnOn(1), turnOn(2)]);
      expect(outlets()).toEqual([false, true]);
      // It stays until the next change.
      expect(shown().changeError?.message).toBe('no');
    });

    it('drops those to one outlet if one to all fails', async () => {
      const { store, sent, changes, outlets } = await loaded(
        strip(false, false),
      );
      store.change({ switch: { on: true } });
      store.change({ switch: { on: false, outlet: 1 } });
      expect(outlets()).toEqual([false, true]);
      changes[0].reject(new Error('no'));
      await pass(1_000);
      expect(sent()).toHaveLength(1);
      expect(outlets()).toEqual([false, false]);
    });
  });

  it('does not let a thermostat hold up a light of the same device', async () => {
    const { store, sent, changes, state } = await loaded(
      item({ light: { on: false }, thermostat: { mode: 'heat' } }),
    );
    store.change(heat(21));
    store.change({ light: { on: true } });
    expect(sent()).toEqual([{ light: { on: true } }]);
    changes[0].reject(new Error('no'));
    await flush();
    expect(state()).toMatchObject({
      light: { on: false },
      thermostat: { heatCelsius: 21 },
    });
    await pass(1_000);
    expect(sent()[1]).toEqual(heat(21));
  });

  it.each([
    [500, true],
    [403, false],
    [404, false],
  ])('after a %s, keeps readings: %s', async (status, isKept) => {
    const sensor = { temperature: { value: 20, observedAt: 'x' } };
    const { store, gets, state } = await loaded({
      ...item({ sensor, light: { on: true } }),
      capabilities: { sensor: { measures: ['temperature'] } },
    });
    store.load();
    gets[1].reject(
      await ResponseError.fromResponse(new Response('', { status })),
    );
    await flush();
    expect(state()).toEqual(isKept ? { reachable: true, sensor } : undefined);
  });
});
