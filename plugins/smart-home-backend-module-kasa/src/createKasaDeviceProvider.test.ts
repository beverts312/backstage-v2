import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { DeviceProviderEvent } from '@beverts312/backstage-plugin-smart-home-node';
import { createKasaDeviceProvider } from './createKasaDeviceProvider';

const { dimmer, login, plug, strip } = FAKE_KASA;

describe('createKasaDeviceProvider', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  async function start({ isReady = true } = {}) {
    const fake = await FakeKasa.start();
    cleanups.push(() => fake.close());
    const logger = mockServices.logger.mock();
    const kasa = createKasaService({ config: new ConfigReader({}), logger });
    cleanups.push(() => kasa.stop());
    const provider = createKasaDeviceProvider({
      isReady: () => isReady,
      kasa,
      logger,
    });
    const events: DeviceProviderEvent[] = [];
    cleanups.push(provider.subscribe!(event => events.push(event)));
    kasa.setDevices(fake.sources);
    while (kasa.listDevices().filter(d => d.reachable).length < 4) {
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
    }
    const getState = async (id: string) =>
      (await provider.getStates([id])).get(id);
    return { events, fake, getState, logger, provider };
  }

  it('describes every device, also one that never answered', async () => {
    const { provider } = await start();
    const devices = await provider.listDevices();
    expect(
      devices.map(d => [d.name, d.type, d.model, Object.keys(d.capabilities)]),
    ).toEqual([
      ['Coffee machine', 'plug', 'HS103', ['switch']],
      ['Desk strip', 'power-strip', 'KP303', ['switch']],
      ['Porch light', 'switch', 'HS200', ['switch']],
      ['Dining room', 'dimmer', 'HS220', ['light']],
      ['Garage fan', 'plug', undefined, ['switch']],
      ['Hallway lamp', 'plug', undefined, ['switch']],
    ]);
    expect(provider.getStatus()).toBe('ok');
  });

  it('does not say that there are none before it has looked', async () => {
    const { provider } = await start({ isReady: false });
    expect(provider.getStatus()).toBe('unavailable');
    await expect(provider.listDevices()).rejects.toThrow('looked for');
  });

  it('gives states, with how the device is doing', async () => {
    const { getState } = await start();
    expect(await getState(strip)).toMatchObject({
      reachable: true,
      switch: {
        on: false,
        protected: true,
        outlets: [
          { outlet: 1, name: 'Monitor', on: false, protected: false },
          { outlet: 2, name: 'Desk lamp', on: false, protected: false },
          { outlet: 3, name: 'Freezer', on: false, protected: true },
        ],
      },
    });
    expect(await getState(dimmer)).toEqual({
      reachable: true,
      light: { on: false, brightness: 60 },
      diagnostics: {
        lastSeenAt: expect.any(String),
        signalDbm: -78,
        firmware: expect.any(String),
        hardware: expect.any(String),
      },
    });
    expect(await getState(login)).toEqual({
      reachable: false,
      diagnostics: {},
    });
  });

  it('switches and dims, and tells of it', async () => {
    const { events, provider } = await start();
    events.length = 0;
    expect(
      await provider.setState!(strip, { switch: { on: true, outlet: 2 } }),
    ).toMatchObject({ switch: { on: true } });
    expect(
      await provider.setState!(dimmer, { light: { on: true, brightness: 20 } }),
    ).toMatchObject({ light: { on: true, brightness: 20 } });
    expect(events).toContainEqual({
      type: 'state',
      deviceIds: [strip],
      capabilities: ['switch'],
    });
    expect(events).toContainEqual({
      type: 'state',
      deviceIds: [dimmer],
      capabilities: ['light'],
    });
    expect(events).not.toContainEqual({ type: 'devices' });
  });

  it.each([
    ['a protected outlet', strip, { switch: { on: true, outlet: 3 } }],
    ['a strip with a protected outlet', strip, { switch: { on: true } }],
  ])('refuses %s', async (_, id, change) => {
    const { fake, provider } = await start();
    await expect(provider.setState!(id, change)).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(fake.devices.strip.commands).toEqual([]);
  });

  it.each([
    [dimmer, { switch: { on: true } }, 'has no switch'],
    [plug, { light: { on: true } }, 'has no light'],
    [dimmer, { light: { on: true, color: '#ff0000' } }, 'only have a bright'],
  ])('refuses what %s can not do', async (id, change, message) => {
    const { provider } = await start();
    await expect(provider.setState!(id, change)).rejects.toMatchObject({
      name: 'InputError',
      message: expect.stringContaining(message),
    });
  });

  it('keeps addresses out of what users are told', async () => {
    const { fake, logger, provider } = await start();
    const on = { switch: { on: true } };
    await expect(provider.setState!(login, on)).rejects.toMatchObject({
      name: 'DeviceError',
      message: "Hallway lamp hasn't answered yet",
    });
    fake.devices.plug.set({ online: false });
    await expect(provider.setState!(plug, on)).rejects.toMatchObject({
      name: 'DeviceError',
      message: "Coffee machine can't be reached",
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('127.0.0.1'),
    );
  });
});
