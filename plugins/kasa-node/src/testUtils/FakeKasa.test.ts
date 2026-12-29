import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createKasaService } from '../createKasaService';
import { FAKE_KASA, FakeKasa } from './FakeKasa';
import { waitFor } from './waitFor';

describe('FakeKasa', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  async function start() {
    const fake = await FakeKasa.start();
    cleanups.push(() => fake.close());
    const kasa = createKasaService({
      config: new ConfigReader({ kasa: { pollInterval: { seconds: 2 } } }),
      logger: mockServices.logger.mock(),
    });
    cleanups.push(() => kasa.stop());
    const get = (ref: string) =>
      kasa.listDevices().find(({ entityRef }) => entityRef === ref)!;
    kasa.setDevices(fake.sources);
    await waitFor(() =>
      expect(
        kasa.listDevices().filter(({ reachable }) => reachable),
      ).toHaveLength(4),
    );
    return { fake, get, kasa };
  }

  it('has every kind of device', async () => {
    const { kasa } = await start();
    expect(
      kasa.listDevices().map(d => [d.name, d.type, d.reachable, d.protected]),
    ).toEqual([
      ['Coffee machine', 'plug', true, false],
      ['Desk strip', 'power-strip', true, true],
      ['Porch light', 'switch', true, false],
      ['Dining room', 'dimmer', true, false],
      ['Garage fan', undefined, false, false],
      ['Hallway lamp', undefined, false, false],
    ]);
  });

  it('can be changed from outside', async () => {
    const { fake, get, kasa } = await start();
    const changed = new Set<string>();
    kasa.subscribe(({ entityRefs }) =>
      entityRefs.forEach(ref => changed.add(ref)),
    );
    const { strip, dimmer, offline } = FAKE_KASA;
    fake.devices.strip.set({ on: true, outlet: 2 });
    fake.devices.dimmer.set({ on: true, brightness: 5 });
    fake.devices.offline.set({ online: true });
    await waitFor(() =>
      expect(changed).toEqual(new Set([strip, dimmer, offline])),
    );
    expect(get(strip).outlets!.map(({ on }) => on)).toEqual([
      false,
      true,
      false,
    ]);
    expect(get(dimmer)).toMatchObject({ on: true, brightness: 5 });
  });

  it('can run several times at once, each with its own state', async () => {
    const [a, b] = await Promise.all([start(), start()]);
    await a.kasa.setState(FAKE_KASA.plug, { on: true });
    expect(b.get(FAKE_KASA.plug).on).toBe(false);
  });

  it('goes on with the other listeners when one fails', async () => {
    const { fake, kasa } = await start();
    const listener = jest.fn();
    kasa.subscribe(() => {
      throw new Error('must not matter');
    });
    const unsubscribe = kasa.subscribe(listener);
    await kasa.setState(FAKE_KASA.plug, { on: true });
    expect(listener).toHaveBeenCalledWith({ entityRefs: [FAKE_KASA.plug] });
    listener.mockClear();
    unsubscribe();
    await kasa.setState(FAKE_KASA.plug, { on: false });
    expect(listener).not.toHaveBeenCalled();
    expect(fake.devices.plug.commands).toHaveLength(2);
  });
});
