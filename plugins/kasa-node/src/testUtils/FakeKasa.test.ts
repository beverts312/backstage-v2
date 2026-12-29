import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createKasaService } from '../createKasaService';
import { FAKE_KASA, FakeKasa } from './FakeKasa';

describe('FakeKasa', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  async function start() {
    const fake = await FakeKasa.start();
    cleanups.push(() => fake.close());
    const kasa = createKasaService({
      config: new ConfigReader({
        kasa: { ...fake.config, pollInterval: { seconds: 2 } },
      }),
      logger: mockServices.logger.mock(),
    });
    cleanups.push(() => kasa.stop());
    return { fake, kasa };
  }

  it('has every kind of device', async () => {
    const { kasa } = await start();
    const devices = await kasa.listDevices();
    expect(devices.map(d => [d.type, d.name, d.protected])).toEqual([
      ['plug', 'Coffee machine', false],
      ['power-strip', 'Desk strip', true],
      ['outlet', 'Monitor', false],
      ['outlet', 'Desk lamp', false],
      ['outlet', 'Freezer', true],
      ['switch', 'Porch light', false],
      ['dimmer', 'Dining room', false],
    ]);
    expect(kasa.listHosts().map(({ connection }) => connection)).toEqual([
      ...Array(4).fill('connected'),
      'offline',
      'offline',
    ]);
    expect(kasa.listHosts()[5].error).toContain('TP-Link login');
  });

  it('can be changed from outside', async () => {
    const { fake, kasa } = await start();
    await kasa.listDevices();
    const changed = new Set<string>();
    kasa.subscribe(event => {
      if (event.type === 'state') {
        event.deviceIds.forEach(id => changed.add(id));
      }
    });
    fake.devices.strip.set({ on: true, outlet: 2 });
    fake.devices.dimmer.set({ on: true, brightness: 5 });
    fake.devices.offline.set({ online: true });
    const { strip, outlets, dimmer, offline } = FAKE_KASA;
    const deadline = Date.now() + 4_000;
    while (!changed.has(offline) && Date.now() < deadline) {
      await new Promise(resolve => {
        setTimeout(resolve, 50);
      });
    }
    expect(changed).toEqual(new Set([strip, outlets[1], dimmer, offline]));
    expect(await kasa.getState(dimmer)).toEqual({
      on: true,
      brightness: 5,
      reachable: true,
    });
  });

  it('can run several times at once, each with its own state', async () => {
    const [a, b] = await Promise.all([start(), start()]);
    await a.kasa.setState(FAKE_KASA.plug, { on: true });
    expect(await b.kasa.getState(FAKE_KASA.plug)).toMatchObject({ on: false });
  });

  it('leaves nothing running when a port is taken', async () => {
    const { fake } = await start();
    const { port } = fake.devices.dimmer.address;
    await expect(
      FakeKasa.start({ ports: [0, 0, 0, port, 0] }),
    ).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });
});
