import { ConfigReader } from '@backstage/config';
import {
  mockServices,
  ServiceFactoryTester,
} from '@backstage/backend-test-utils';
import { createHueService } from './createHueService';
import { hueServiceRef } from './serviceRef';
import { FAKE_HUE, FakeHueBridge, RunningFakeHueBridge } from './testUtils';
import { issueCertificate } from './__testUtils__/certificates';
import { HueEvent, HueService, HueTargetRef } from './types';

const target = (resourceId: string): HueTargetRef => ({
  bridge: 'home',
  resourceId,
});
const COLOR = target(FAKE_HUE.colorLight);
const WHITE = target(FAKE_HUE.whiteLight);
const PLUG = target(FAKE_HUE.plug);
const ROOM = target(FAKE_HUE.room);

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

describe('HueService', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup();
    }
  });

  let fake: FakeHueBridge;
  let logger: ReturnType<typeof mockServices.logger.mock>;
  beforeEach(() => {
    fake = new FakeHueBridge({ eventIntervalMs: 20 });
    logger = mockServices.logger.mock();
  });

  async function listen(tls?: { key: string; cert: string }) {
    const server = await fake.listen(tls);
    cleanups.push(() => server.close());
    return server;
  }

  function connect(server: RunningFakeHueBridge, overrides: object = {}) {
    const hue = createHueService({
      logger,
      config: new ConfigReader({
        hue: {
          bridges: [
            {
              name: 'home',
              host: server.url,
              bridgeId: FAKE_HUE.bridgeId,
              applicationKey: FAKE_HUE.applicationKey,
              ...overrides,
            },
          ],
        },
      }),
    });
    cleanups.push(() => hue.stop());
    return hue;
  }

  function record(hue: HueService) {
    const events: HueEvent[] = [];
    hue.subscribe(event => events.push(event));
    return events;
  }

  const logged = () =>
    JSON.stringify(
      [logger.info, logger.warn, logger.error, logger.debug].map(
        level => level.mock.calls,
      ),
    );

  it('does nothing without config', async () => {
    const hue = await ServiceFactoryTester.from(
      (await (hueServiceRef as any).__defaultFactory(hueServiceRef)) as any,
    ).getSubject();
    expect((hue as HueService).listBridges()).toEqual([]);
    await expect((hue as HueService).listResources('home')).rejects.toThrow(
      /No Hue bridge named 'home'/,
    );
  });

  it('lists what is on the bridge', async () => {
    const hue = connect(await listen());
    const resources = await hue.listResources('home');
    expect(
      resources.map(({ resourceId, type, name }) => [resourceId, type, name]),
    ).toEqual([
      [FAKE_HUE.bridge, 'bridge', 'Hue Bridge'],
      [FAKE_HUE.colorLight, 'light', 'Desk lamp'],
      [FAKE_HUE.whiteLight, 'light', 'Ceiling light'],
      [FAKE_HUE.plug, 'plug', 'Coffee machine'],
      [FAKE_HUE.unreachableLight, 'light', 'Garage light'],
      [FAKE_HUE.dimmerSwitch, 'accessory', 'Office switch'],
      [FAKE_HUE.room, 'room', 'Office'],
      [FAKE_HUE.zone, 'zone', 'Downstairs'],
    ]);
    const temperature = { min: 2000, max: 6536 };
    const find = (id: string) => resources.find(r => r.resourceId === id)!;
    expect(find(FAKE_HUE.colorLight)).toMatchObject({
      capabilities: { brightness: true, color: true, temperature },
      product: { name: 'Hue color lamp', modelId: 'LCA001' },
    });
    expect(find(FAKE_HUE.plug).capabilities).toEqual({
      brightness: false,
      color: false,
    });
    expect(find(FAKE_HUE.dimmerSwitch).capabilities).toBeUndefined();
    expect(find(FAKE_HUE.dimmerSwitch).room).toBe('Office');
    expect(find(FAKE_HUE.plug)).not.toHaveProperty('room');
    expect(find(FAKE_HUE.room)).toMatchObject({
      lights: [FAKE_HUE.colorLight, FAKE_HUE.whiteLight],
      capabilities: { brightness: true, color: true, temperature },
    });
    expect(find(FAKE_HUE.zone).lights).toEqual([
      FAKE_HUE.colorLight,
      FAKE_HUE.plug,
    ]);
    expect(hue.listBridges()).toEqual([
      { name: 'home', bridgeId: FAKE_HUE.bridgeId, connection: 'connected' },
    ]);
  });

  it('reads the state of lights and groups', async () => {
    const hue = connect(await listen());
    await expect(hue.getState(COLOR)).resolves.toEqual({
      on: true,
      brightness: 60,
      temperature: 2732,
      reachable: true,
    });
    await expect(hue.getState(PLUG)).resolves.toEqual({
      on: false,
      reachable: true,
    });
    await expect(
      hue.getState(target(FAKE_HUE.unreachableLight)),
    ).resolves.toEqual({
      on: true,
      brightness: 100,
      color: expect.stringMatching(/^#ff/),
      reachable: false,
    });
    await expect(hue.getState(ROOM)).resolves.toEqual({
      on: true,
      brightness: 60,
      reachable: true,
    });
  });

  it('changes a light', async () => {
    const hue = connect(await listen());
    await expect(
      hue.setState(COLOR, { brightness: 25, color: '#0000ff' }),
    ).resolves.toEqual({
      on: true,
      brightness: 25,
      color: expect.stringMatching(/^#[0-9a-f]{4}ff$/),
      reachable: true,
    });
    await expect(
      hue.setState(COLOR, { temperature: 9000 }),
    ).resolves.toMatchObject({ temperature: 6536, brightness: 25 });
    await expect(hue.setState(COLOR, { on: false })).resolves.toMatchObject({
      on: false,
    });
    expect(fake.commands.map(c => c.body)).toEqual([
      {
        on: { on: true },
        dimming: { brightness: 25 },
        // As close to blue as the light gets.
        color: { xy: { x: expect.any(Number), y: expect.any(Number) } },
      },
      { on: { on: true }, color_temperature: { mirek: 153 } },
      { on: { on: false } },
    ]);
  });

  it('changes a room with one command, and hears about its lights', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    const events = record(hue);
    await expect(hue.setState(ROOM, { brightness: 30 })).resolves.toEqual({
      on: true,
      brightness: 30,
      reachable: true,
    });
    expect(fake.commands).toHaveLength(1);
    await eventually(async () =>
      expect(await hue.getState(WHITE)).toMatchObject({
        on: true,
        brightness: 30,
      }),
    );
    expect(events).toContainEqual({
      type: 'state',
      bridge: 'home',
      resourceIds: expect.arrayContaining([
        FAKE_HUE.colorLight,
        FAKE_HUE.whiteLight,
      ]),
    });
  });

  it('refuses what cannot be done', async () => {
    const hue = connect(await listen());
    await expect(hue.setState(PLUG, { brightness: 5 })).rejects.toThrow(
      'Hue Coffee machine does not support brightness',
    );
    await expect(hue.setState(WHITE, { color: '#ff0000' })).rejects.toThrow(
      'Hue Ceiling light does not support color',
    );
    await expect(
      hue.setState(COLOR, { color: '#ff0000', temperature: 2700 }),
    ).rejects.toThrow(/not both/);
    await expect(
      hue.setState(target(FAKE_HUE.dimmerSwitch), { on: true }),
    ).rejects.toThrow('Hue Office switch is not a light');
    await expect(hue.getState(target('nope'))).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    await expect(
      hue.getState({ ...COLOR, bridge: 'work' }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(fake.commands).toEqual([]);
  });

  it('says when a light could not be reached', async () => {
    const hue = connect(await listen());
    await expect(
      hue.setState(target(FAKE_HUE.unreachableLight), { on: false }),
    ).rejects.toMatchObject({
      name: 'HueCommandError',
      message: expect.stringContaining('communication issues'),
    });
  });

  it('retries when the bridge has too many requests', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    fake.refuseCommands(1);
    await expect(hue.setState(PLUG, { on: true })).resolves.toMatchObject({
      on: true,
    });
    expect(fake.commands).toHaveLength(1);
  });

  it('merges partial events', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    const events = record(hue);
    fake.changeLight(FAKE_HUE.colorLight, { dimming: { brightness: 10 } });
    await eventually(() => expect(events).not.toEqual([]));
    // The temperature was not in the event.
    await expect(hue.getState(COLOR)).resolves.toEqual({
      on: true,
      brightness: 10,
      temperature: 2732,
      reachable: true,
    });
    expect(events).toEqual([
      {
        type: 'state',
        bridge: 'home',
        resourceIds: [FAKE_HUE.colorLight, FAKE_HUE.room, FAKE_HUE.zone],
      },
    ]);
  });

  it('follows renames, additions, removals and lost power', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    const events = record(hue);
    const names = async () =>
      (await hue.listResources('home')).map(({ name }) => name);

    fake.rename(FAKE_HUE.colorLight, 'Reading lamp');
    await eventually(async () =>
      expect(await names()).toContain('Reading lamp'),
    );
    expect(events).toEqual([{ type: 'resources', bridge: 'home' }]);

    const added = fake.addPlug('Heater');
    await eventually(async () => expect(await names()).toContain('Heater'));
    await expect(hue.setState(target(added), { on: true })).resolves.toEqual({
      on: true,
      reachable: true,
    });

    fake.setReachable(FAKE_HUE.whiteLight, false);
    await eventually(async () =>
      expect((await hue.getState(WHITE)).reachable).toBe(false),
    );
    await expect(hue.isReachable(WHITE)).resolves.toBe(false);
    // Another light in it still is.
    await expect(hue.isReachable(ROOM)).resolves.toBe(true);
    await expect(hue.isReachable(target(FAKE_HUE.dimmerSwitch))).resolves.toBe(
      true,
    );
    await expect(hue.isReachable(target('nope'))).rejects.toThrow(
      /nothing with the ID 'nope'/,
    );

    fake.removeDevice(FAKE_HUE.colorLight);
    await eventually(async () =>
      expect(await names()).not.toContain('Reading lamp'),
    );
    const room = (await hue.listResources('home')).find(
      ({ type }) => type === 'room',
    );
    expect(room?.lights).toEqual([FAKE_HUE.whiteLight]);
  });

  it('stops telling an unsubscribed listener, and survives a broken one', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    const listener = jest.fn();
    hue.subscribe(listener)();
    hue.subscribe(() => {
      throw new Error('broken');
    });
    const events = record(hue);
    await hue.setState(PLUG, { on: true });
    expect(events).not.toEqual([]);
    expect(listener).not.toHaveBeenCalled();
  });

  it('reads everything again after losing the connection', async () => {
    const hue = connect(await listen());
    await hue.listResources('home');
    const events = record(hue);
    fake.dropEventStreams();
    // Nobody is listening, so this event is lost.
    await eventually(() =>
      expect(hue.listBridges()[0].connection).toBe('connecting'),
    );
    fake.changeLight(FAKE_HUE.plug, { on: { on: true } });
    // Waits for the new connection.
    await expect(hue.getState(PLUG)).resolves.toMatchObject({ on: true });
    expect(events).toEqual([
      { type: 'connection', bridge: 'home', connected: false },
      { type: 'connection', bridge: 'home', connected: true },
      {
        type: 'state',
        bridge: 'home',
        resourceIds: [FAKE_HUE.plug],
      },
    ]);
  });

  it('reports an offline bridge, and keeps the key out of it', async () => {
    const server = await fake.listen();
    await server.close();
    const hue = connect(server, { applicationKey: 'super-secret' });
    const error = await hue.listResources('home').catch(e => e);
    expect(error.name).toBe('ServiceUnavailableError');
    expect(error.message).toMatch(/^Hue bridge 'home' is offline: /);
    expect(hue.listBridges()[0].connection).toBe('offline');
    expect(logged()).toMatch(/is offline/);
    expect(`${error.stack}${JSON.stringify(error)}${logged()}`).not.toContain(
      'super-secret',
    );
  });

  it('explains a wrong application key, without showing it', async () => {
    const hue = connect(await listen(), { applicationKey: 'super-secret' });
    await expect(hue.getState(COLOR)).rejects.toThrow(
      /refused the application key/,
    );
    expect(logged()).not.toContain('super-secret');
  });

  describe('over TLS', () => {
    const tls = issueCertificate(FAKE_HUE.bridgeId);
    const other = issueCertificate('0000000000000000');

    it('trusts the certificate in config', async () => {
      const server = await listen(tls);
      const hue = connect(server, { certificate: tls.cert });
      await expect(hue.setState(PLUG, { on: true })).resolves.toMatchObject({
        on: true,
      });
    });

    it('trusts a certificate issued by the CA in config', async () => {
      const ca = issueCertificate('root-bridge');
      const leaf = issueCertificate(FAKE_HUE.bridgeId.toUpperCase(), ca);
      const server = await listen(leaf);
      // The CA, or only the certificate it issued.
      for (const certificate of [ca.cert, leaf.cert]) {
        const hue = connect(server, { certificate });
        await expect(hue.getState(PLUG)).resolves.toBeDefined();
      }
    });

    it.each([
      ['another certificate', tls, other.cert, /certificate/],
      ['another bridge', other, other.cert, /not for bridge/],
    ])(
      'refuses %s, and sends it nothing',
      async (_, served, certificate, message) => {
        const handler = jest.spyOn(fake as any, 'handle');
        const server = await listen(served);
        const hue = connect(server, { certificate });
        await expect(hue.getState(PLUG)).rejects.toThrow(message);
        expect(handler).not.toHaveBeenCalled();
      },
    );
  });
});

describe('FakeHueBridge pairing', () => {
  it('needs the link button', async () => {
    const fake = new FakeHueBridge();
    const server = await fake.listen();
    const pair = async () =>
      (
        await fetch(`${server.url}/api`, {
          method: 'POST',
          body: JSON.stringify({ devicetype: 'backstage#test' }),
        })
      ).json();
    try {
      expect(await pair()).toMatchObject([
        { error: { description: 'link button not pressed' } },
      ]);
      fake.pressLinkButton();
      const [{ success }] = (await pair()) as any;
      const response = await fetch(`${server.url}/clip/v2/resource/light`, {
        headers: { 'hue-application-key': success.username },
      });
      expect(((await response.json()) as any).data).toHaveLength(4);
    } finally {
      await server.close();
    }
  });
});
