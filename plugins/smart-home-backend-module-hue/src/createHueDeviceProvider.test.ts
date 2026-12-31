import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { createHueService } from '@beverts312/backstage-plugin-hue-node';
import {
  FAKE_HUE,
  FakeHueBridge,
  RunningFakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';
import { DeviceProviderEvent } from '@beverts312/backstage-plugin-smart-home-node';
import { createHueDeviceProvider } from './createHueDeviceProvider';

const home = (id: string) => `home/${id}`;
const COLOR = home(FAKE_HUE.colorLight);
const PLUG = home(FAKE_HUE.plug);
const ROOM = home(FAKE_HUE.room);

async function eventually(check: () => void | Promise<void>) {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
}

describe('createHueDeviceProvider', () => {
  const cleanups: Array<() => unknown> = [];
  let fake: FakeHueBridge;
  let bridge: RunningFakeHueBridge;
  beforeEach(async () => {
    fake = new FakeHueBridge({ eventIntervalMs: 20 });
    bridge = await fake.listen();
    cleanups.push(() => bridge.close());
  });
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup();
    }
  });

  function connect(hosts: Record<string, string> = { home: bridge.url }) {
    const hue = createHueService({
      config: new ConfigReader({
        hue: {
          bridges: Object.entries(hosts).map(([name, host]) => ({
            name,
            host,
            bridgeId: FAKE_HUE.bridgeId,
            applicationKey: FAKE_HUE.applicationKey,
          })),
        },
      }),
      logger: mockServices.logger.mock(),
    });
    cleanups.push(() => hue.stop());
    return { hue, provider: createHueDeviceProvider(hue) };
  }

  it('says what each thing on a bridge is and can do', async () => {
    const { provider } = connect();
    const devices = await provider.listDevices();
    expect(
      devices.map(({ capabilities, deviceId, name, roomHint, type }) => [
        deviceId,
        name,
        type,
        Object.keys(capabilities).join(),
        roomHint,
      ]),
    ).toEqual([
      [home(FAKE_HUE.bridge), 'Hue Bridge', 'bridge', '', undefined],
      [COLOR, 'Desk lamp', 'light', 'light', 'Office'],
      [home(FAKE_HUE.whiteLight), 'Ceiling light', 'light', 'light', 'Office'],
      [PLUG, 'Coffee machine', 'plug', 'switch', undefined],
      [
        home(FAKE_HUE.unreachableLight),
        'Garage light',
        'light',
        'light',
        undefined,
      ],
      [home(FAKE_HUE.dimmerSwitch), 'Office switch', 'accessory', '', 'Office'],
      [ROOM, 'Office', 'light-group', 'light', undefined],
      [home(FAKE_HUE.zone), 'Downstairs', 'light-group', 'light', undefined],
    ]);
    expect(devices[1]).toMatchObject({
      model: 'LCA001',
      capabilities: {
        light: {
          brightness: true,
          color: true,
          temperature: { min: 2000, max: 6536 },
        },
      },
    });
    expect(provider.getStatus()).toBe('ok');
  });

  it('gives the state of each, also of what has nothing to control', async () => {
    const { provider } = connect();
    const ids = (await provider.listDevices()).map(each => each.deviceId);
    const states = await provider.getStates([...ids, home('gone'), 'odd']);
    expect(states.get(COLOR)).toEqual({
      reachable: true,
      light: { on: true, brightness: 60, temperature: 2732 },
    });
    expect(states.get(PLUG)).toEqual({
      reachable: true,
      switch: { on: false, protected: false },
    });
    // Its lights may differ, so it has no color or temperature.
    expect(states.get(ROOM)).toEqual({
      reachable: true,
      light: { on: true, brightness: 60 },
    });
    expect(states.get(home(FAKE_HUE.unreachableLight))).toMatchObject({
      reachable: false,
    });
    for (const id of [FAKE_HUE.bridge, FAKE_HUE.dimmerSwitch]) {
      expect(states.get(home(id))).toEqual({ reachable: true });
    }
    for (const id of [home('gone'), 'odd']) {
      expect(states.get(id)).toMatchObject({ name: 'NotFoundError' });
    }
  });

  it('changes lights, plugs and rooms, and tells of it', async () => {
    const { provider } = connect();
    await provider.listDevices();
    const events: DeviceProviderEvent[] = [];
    const stop = provider.subscribe!(event => events.push(event));
    await expect(
      provider.setState!(PLUG, { switch: { on: true } }),
    ).resolves.toEqual({
      reachable: true,
      switch: { on: true, protected: false },
    });
    expect(events[0]).toEqual({
      type: 'state',
      deviceIds: [PLUG],
      capabilities: ['light', 'switch'],
    });

    await expect(
      provider.setState!(ROOM, { light: { on: true, brightness: 20 } }),
    ).resolves.toMatchObject({ light: { on: true, brightness: 20 } });
    // One command for all of them.
    expect(fake.commands.map(({ type }) => type)).toEqual([
      'light',
      'grouped_light',
    ]);
    await eventually(async () =>
      expect((await provider.getStates([COLOR])).get(COLOR)).toMatchObject({
        light: { brightness: 20 },
      }),
    );
    stop();
  });

  it('refuses what a device cannot do', async () => {
    const { provider } = connect();
    for (const [id, change, message] of [
      [PLUG, { light: { on: true } }, /has no light/],
      [PLUG, { switch: { on: true, outlet: 2 } }, /only has one outlet/],
      [COLOR, { switch: { on: true } }, /has no switch/],
      [
        home(FAKE_HUE.whiteLight),
        { light: { color: '#ff0000' } },
        /does not support color/,
      ],
      [home(FAKE_HUE.dimmerSwitch), { light: { on: true } }, /is not a light/],
    ] as const) {
      await expect(provider.setState!(id, change)).rejects.toMatchObject({
        name: 'InputError',
        message: expect.stringMatching(message),
      });
    }
    await expect(
      provider.setState!(home('gone'), { light: { on: true } }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(fake.commands).toEqual([]);
    // The bridge says that this one has no power.
    await expect(
      provider.setState!(home(FAKE_HUE.unreachableLight), {
        light: { on: false },
      }),
    ).rejects.toMatchObject({
      name: 'DeviceError',
      status: 502,
      message: expect.stringMatching(/communication issues/),
    });
  });

  it('keeps the lights of one bridge working while another is offline', async () => {
    const cabin = await new FakeHueBridge({ eventIntervalMs: 20 }).listen();
    const { hue, provider } = connect({ home: bridge.url, cabin: cabin.url });
    const listener = jest.fn();
    provider.subscribe!(listener);
    expect(await provider.listDevices()).toHaveLength(16);

    await cabin.close();
    await eventually(() => expect(provider.getStatus()).toBe('partial'));
    expect(hue.listBridges()[1].connection).toBe('offline');
    expect(listener).toHaveBeenCalledWith({ type: 'devices' });
    // Those of before, which say why.
    expect(await provider.listDevices()).toHaveLength(16);
    const lamp = `cabin/${FAKE_HUE.colorLight}`;
    const states = await provider.getStates([COLOR, lamp]);
    expect(states.get(COLOR)).toMatchObject({ reachable: true });
    const offline = {
      name: 'DeviceError',
      message: "Hue bridge 'cabin' is offline",
    };
    expect(states.get(lamp)).toMatchObject(offline);
    await expect(
      provider.setState!(lamp, { light: { on: false } }),
    ).rejects.toMatchObject(offline);
    await expect(
      provider.setState!(COLOR, { light: { on: false } }),
    ).resolves.toMatchObject({ light: { on: false } });
  }, 20_000);

  it('is not available if no bridge has been reached', async () => {
    await bridge.close();
    cleanups.length = 0;
    const { provider } = connect();
    await expect(provider.listDevices()).rejects.toMatchObject({
      name: 'DeviceError',
      message: "Hue bridge 'home' is offline",
    });
    expect(provider.getStatus()).toBe('unavailable');
  });
});
