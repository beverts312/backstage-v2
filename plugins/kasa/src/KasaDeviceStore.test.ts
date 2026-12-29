import {
  KasaDevice,
  KasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaDeviceSnapshot, KasaDeviceStore } from './KasaDeviceStore';

const DIMMER: KasaDevice = {
  entityRef: 'resource:default/a',
  name: 'A',
  protected: false,
  reachable: true,
  on: false,
  brightness: 60,
};
const STRIP: KasaDevice = {
  ...DIMMER,
  brightness: undefined,
  outlets: [1, 2].map(outlet => ({
    outlet,
    name: `${outlet}`,
    on: false,
    protected: false,
  })),
};

/** A backend whose answers to changes are given by the test. */
async function setup(device: KasaDevice) {
  const answers: Array<(result: KasaDevice | Error) => void> = [];
  const load = jest.fn(async () => device);
  const change = jest.fn(
    (_: KasaStateChange) =>
      new Promise<KasaDevice>((resolve, reject) => {
        answers.push(result =>
          result instanceof Error ? reject(result) : resolve(result),
        );
      }),
  );
  let snapshot: KasaDeviceSnapshot = {};
  const store = new KasaDeviceStore({ load, change }, next => {
    snapshot = next;
  });
  await store.load();
  return {
    store,
    load,
    change,
    get: () => snapshot,
    /** Answers the request that is being made. */
    answer: async (result: KasaDevice | Error) => {
      answers.shift()!(result);
      await new Promise(resolve => {
        setTimeout(resolve, 130);
      });
    },
  };
}

describe('KasaDeviceStore', () => {
  it('shows a change at once, and sends only the last of a drag', async () => {
    const { store, change, get, answer } = await setup(DIMMER);
    store.change({ brightness: 10 });
    store.change({ on: false });
    store.change({ brightness: 20 });
    store.change({ brightness: 30 });
    expect(get().device).toMatchObject({ on: true, brightness: 30 });
    await answer({ ...DIMMER, on: true, brightness: 10 });
    expect(get().device).toMatchObject({ on: true, brightness: 30 });
    await answer({ ...DIMMER, on: true, brightness: 30 });
    expect(change.mock.calls).toEqual([
      [{ brightness: 10 }],
      [{ brightness: 30 }],
    ]);
  });

  it('keeps changes to other outlets, also when one fails', async () => {
    const { store, load, change, get, answer } = await setup(STRIP);
    const states = () => get().device!.outlets!.map(({ on }) => on);
    store.change({ on: true, outlet: 1 });
    store.change({ on: true, outlet: 2 });
    expect(states()).toEqual([true, true]);
    await answer(new Error('no'));
    expect(states()).toEqual([false, true]);
    expect(get().changeError?.message).toBe('no');
    const outlets = STRIP.outlets!.map(item => ({
      ...item,
      on: item.outlet === 2,
    }));
    load.mockResolvedValue({ ...STRIP, on: true, outlets });
    await answer({ ...STRIP, on: true, outlets });
    expect(change).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(2);
    expect(states()).toEqual([false, true]);
    expect(get().device?.on).toBe(true);
    // It stays until the next change.
    expect(get().changeError?.message).toBe('no');
  });

  it('does not show what was loaded before a change', async () => {
    const { store, load, get, answer } = await setup(DIMMER);
    let answerLoad: (device: KasaDevice) => void = () => {};
    load.mockReturnValueOnce(
      new Promise(resolve => {
        answerLoad = resolve;
      }),
    );
    store.load();
    store.change({ on: true });
    answerLoad(DIMMER);
    await Promise.resolve();
    expect(get().device?.on).toBe(true);
    load.mockResolvedValue({ ...DIMMER, on: true });
    await answer({ ...DIMMER, on: true });
    expect(load).toHaveBeenCalledTimes(3);
    expect(get().device?.on).toBe(true);
  });
});
