import { mockServices } from '@backstage/backend-test-utils';
import { KasaEvent } from '@beverts312/backstage-plugin-kasa-common';
import { KasaNetwork } from './KasaNetwork';
import { FakeKasaDevice } from './testUtils/FakeKasaDevice';
import { LATITUDE, stripSysinfo, sysinfo } from './testUtils/sysinfo';
import { waitFor } from './testUtils/waitFor';
import { KasaDeviceSource } from './types';

const refOf = (id: string) => `resource:default/kasa-${id}`;

describe('KasaNetwork', () => {
  const fakes: FakeKasaDevice[] = [];
  let network: KasaNetwork | undefined;
  let events: KasaEvent[];
  let logs: string[];

  const add = async (info: Record<string, any>) => {
    const fake = await FakeKasaDevice.start(info);
    fakes.push(fake);
    return fake;
  };

  const source = (
    id: string,
    at?: FakeKasaDevice,
    more: Partial<KasaDeviceSource> = {},
  ): KasaDeviceSource => ({
    entityRef: refOf(id),
    name: `Entity ${id}`,
    macAddress: `00:00:5e:00:53:${id}`,
    host: at?.host,
    protected: false,
    ...more,
  });

  const get = (id: string) =>
    network!.listDevices().find(({ entityRef }) => entityRef === refOf(id))!;

  /** Waits for `reachable` devices to answer. */
  const start = async (
    sources: KasaDeviceSource[],
    options: {
      pollIntervalMs?: number;
      reachable?: number;
      timeoutMs?: number;
    } = {},
  ) => {
    const log = (message: string) => logs.push(message);
    network = new KasaNetwork({
      pollIntervalMs: options.pollIntervalMs ?? 20,
      logger: mockServices.logger.mock({ info: log, warn: log, error: log }),
      emit: event => events.push(event),
      limits: { timeoutMs: options.timeoutMs ?? 1_000, maxRetryMs: 50 },
    });
    network.setDevices(sources);
    await waitFor(() =>
      expect(
        network!.listDevices().filter(({ reachable }) => reachable),
      ).toHaveLength(options.reachable ?? sources.length),
    );
    return network;
  };

  /** Then nothing is noticed but by a change. */
  const RARELY = { pollIntervalMs: 60_000 };

  beforeEach(() => {
    events = [];
    logs = [];
  });
  afterEach(async () => {
    network?.stop();
    await Promise.all(fakes.splice(0).map(fake => fake.close()));
  });

  it('lists devices with their outlets, without their location', async () => {
    const plug = await add(sysinfo('31'));
    const strip = await add(stripSysinfo('32', 2));
    await start([source('31', plug), source('32', strip)]);
    expect(get('31')).toEqual({
      entityRef: refOf('31'),
      name: 'Entity 31',
      type: 'plug',
      model: 'HS103',
      firmware: '1.0.3 Build 1',
      hardware: '5.0',
      signalDbm: -50,
      on: false,
      protected: false,
      reachable: true,
      lastSeenAt: expect.any(String),
    });
    expect(get('32').outlets).toEqual([
      { outlet: 1, name: 'Outlet 32-1', on: false, protected: false },
      { outlet: 2, name: 'Outlet 32-2', on: false, protected: false },
    ]);
    const all = JSON.stringify([network!.listDevices(), events, logs]);
    expect(all).not.toContain(String(LATITUDE));
  });

  it('follows changes made elsewhere, over one connection', async () => {
    const plug = await add(sysinfo('31'));
    await start([source('31', plug)]);
    events = [];
    plug.set({ on: true });
    await waitFor(() =>
      expect(events).toEqual([{ entityRefs: [refOf('31')] }]),
    );
    expect(get('31').on).toBe(true);
    plug.info.rssi = -70;
    await waitFor(() => expect(get('31').signalDbm).toBe(-70));
    expect(events).toHaveLength(1);
    expect(plug.connections).toBe(1);
  });

  it('follows what devices there are', async () => {
    const a = await add(sysinfo('31'));
    const b = await add(sysinfo('32'));
    const kasa = await start([source('31', a)]);
    events = [];
    kasa.setDevices([source('31', a, { name: 'Lamp' }), source('32', b)]);
    await waitFor(() => expect(get('32').reachable).toBe(true));
    expect(get('31')).toMatchObject({ name: 'Lamp', reachable: true });
    // It isn't connected to again.
    expect(a.connections).toBe(1);
    expect(events[0].entityRefs).toEqual([refOf('31'), refOf('32')]);
    events = [];
    kasa.setDevices([source('32', b)]);
    expect(events).toEqual([{ entityRefs: [refOf('31')] }]);
    expect(kasa.listDevices()).toHaveLength(1);
    await expect(kasa.setState(refOf('31'), { on: true })).rejects.toThrow(
      /There is no Kasa device/,
    );
  });

  it('switches a plug, one outlet and a whole strip', async () => {
    const plug = await add(sysinfo('31'));
    const strip = await add(stripSysinfo('32'));
    const kasa = await start([source('31', plug), source('32', strip)]);
    const states = () => strip.info.children.map((c: any) => c.state);
    expect(await kasa.setState(refOf('31'), { on: true })).toMatchObject({
      on: true,
      reachable: true,
    });
    await kasa.setState(refOf('32'), { on: true, outlet: 2 });
    expect(states()).toEqual([0, 1, 0]);
    expect(get('32').on).toBe(true);
    // The one that is on already gets no command.
    strip.commands.length = 0;
    await kasa.setState(refOf('32'), { on: true });
    expect(states()).toEqual([1, 1, 1]);
    expect(strip.commands).toHaveLength(2);
    for (const [id, outlet] of [
      ['31', 1],
      ['32', 4],
    ] as const) {
      await expect(
        kasa.setState(refOf(id), { on: true, outlet }),
      ).rejects.toThrow(`Entity ${id} has no outlet ${outlet}`);
    }
  });

  it('dims, and turns on at the new brightness', async () => {
    const dimmer = await add(sysinfo('31', { brightness: 80 }));
    const plug = await add(sysinfo('32'));
    const kasa = await start([source('31', dimmer), source('32', plug)]);
    expect(await kasa.setState(refOf('31'), { brightness: 20 })).toMatchObject({
      on: true,
      brightness: 20,
    });
    expect(dimmer.commands).toEqual([
      { 'smartlife.iot.dimmer': { set_brightness: { brightness: 20 } } },
      { system: { set_relay_state: { state: 1 } } },
    ]);
    await expect(
      kasa.setState(refOf('32'), { brightness: 20 }),
    ).rejects.toThrow('Kasa Entity 32 does not support brightness');
  });

  it('merges changes that are waiting, for the same outlet', async () => {
    const dimmer = await add(sysinfo('31', { brightness: 80, relay_state: 1 }));
    const strip = await add(stripSysinfo('32'));
    const kasa = await start(
      [source('31', dimmer), source('32', strip)],
      RARELY,
    );
    await Promise.all([
      ...[10, 20, 30, 40].map(brightness =>
        kasa.setState(refOf('31'), { brightness }),
      ),
      ...[1, 2].map(outlet => kasa.setState(refOf('32'), { on: true, outlet })),
    ]);
    expect(dimmer.info.brightness).toBe(40);
    expect(dimmer.commands).toHaveLength(1);
    expect(strip.commands).toHaveLength(2);
  });

  describe('protection', () => {
    const on = { on: true };
    const refused = { name: 'NotAllowedError' };

    it('refuses a device, or an outlet and with it the strip', async () => {
      const plug = await add(sysinfo('31'));
      const strip = await add(stripSysinfo('32'));
      const kasa = await start([
        source('31', plug, { protected: true }),
        source('32', strip, { protected: [2] }),
      ]);
      expect(get('31').protected).toBe(true);
      expect(get('32').protected).toBe(true);
      expect(get('32').outlets!.map(o => o.protected)).toEqual([
        false,
        true,
        false,
      ]);
      for (const [id, change] of [
        ['31', on],
        ['32', on],
        ['32', { on: true, outlet: 2 }],
      ] as const) {
        await expect(kasa.setState(refOf(id), change)).rejects.toMatchObject(
          refused,
        );
      }
      expect([...plug.commands, ...strip.commands]).toEqual([]);
      await kasa.setState(refOf('32'), { on: true, outlet: 1 });
      expect(strip.commands).toHaveLength(1);
    });

    it('covers the whole strip for an outlet that it lacks', async () => {
      const strip = await add(stripSysinfo('32'));
      const kasa = await start([source('32', strip, { protected: [7] })]);
      await expect(
        kasa.setState(refOf('32'), { on: true, outlet: 1 }),
      ).rejects.toMatchObject(refused);
      expect(logs.filter(log => log.includes('outlets to protect'))).toEqual([
        expect.stringContaining('7'),
      ]);
    });

    it('covers a plug that is said to have outlets', async () => {
      const plug = await add(sysinfo('31'));
      const kasa = await start([source('31', plug, { protected: [1] })]);
      await expect(kasa.setState(refOf('31'), on)).rejects.toMatchObject(
        refused,
      );
    });

    it('holds for a device that never answered', async () => {
      const kasa = await start(
        [
          source('31', undefined, { protected: true }),
          source('32', undefined, { protected: [2] }),
        ],
        { reachable: 0 },
      );
      for (const id of ['31', '32']) {
        await expect(kasa.setState(refOf(id), on)).rejects.toMatchObject(
          refused,
        );
      }
    });

    it('holds from when it is set, also for a change that waits', async () => {
      const plug = await add(sysinfo('31'));
      const kasa = await start([source('31', plug)], RARELY);
      const waiting = kasa.setState(refOf('31'), on);
      kasa.setDevices([source('31', plug, { protected: true })]);
      await expect(waiting).rejects.toMatchObject(refused);
      expect(plug.commands).toEqual([]);
    });
  });

  it('never uses another device at the same address', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = await start([source('31', plug)], RARELY);
    const { info } = plug;
    for (const other of [sysinfo('32'), { ...info, mac: undefined }]) {
      plug.info = other;
      await expect(
        kasa.setState(refOf('31'), { on: true }),
      ).rejects.toMatchObject({
        name: 'ServiceUnavailableError',
        message: expect.stringMatching(/another Kasa device|its MAC address/),
      });
    }
    expect(plug.commands).toEqual([]);
    expect(get('31')).toMatchObject({ reachable: false, on: false });
  });

  it('follows devices that swap addresses', async () => {
    const a = await add(sysinfo('31'));
    const b = await add(sysinfo('32'));
    const kasa = await start([source('31', a), source('32', b)], RARELY);
    [a.info, b.info] = [b.info, a.info];
    kasa.setDevices([source('31', b), source('32', a)]);
    await kasa.setState(refOf('31'), { on: true });
    expect(b.info).toMatchObject({ alias: 'Device 31', relay_state: 1 });
    expect(a.commands).toEqual([]);
    await waitFor(() => expect(get('32').reachable).toBe(true));
  });

  it('connects at once when an address is found, and then keeps it', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = await start([source('31')], { ...RARELY, reachable: 0 });
    await waitFor(() =>
      expect(logs).toEqual([
        'Kasa Entity 31 is offline: its address is not known',
      ]),
    );
    kasa.setDevices([source('31', plug)]);
    await waitFor(() => expect(get('31').reachable).toBe(true));
    kasa.setDevices([source('31')]);
    await kasa.setState(refOf('31'), { on: true });
    expect(plug.info.relay_state).toBe(1);
  });

  it('keeps an offline device as it was, and finds it again', async () => {
    const plug = await add(sysinfo('31', { relay_state: 1 }));
    const kasa = await start([source('31', plug)]);
    await plug.close();
    await waitFor(() =>
      expect(get('31')).toMatchObject({ on: true, reachable: false }),
    );
    expect(get('31').lastSeenAt).toBeDefined();
    expect(get('31').signalDbm).toBeUndefined();
    await expect(
      kasa.setState(refOf('31'), { on: false }),
    ).rejects.toMatchObject({ name: 'ServiceUnavailableError' });
    // It is logged once, not at each attempt.
    expect(logs.filter(log => log.includes('offline'))).toEqual([
      expect.stringContaining('may need a TP-Link login'),
    ]);
    await plug.listen();
    await waitFor(() => expect(get('31').reachable).toBe(true));
  });

  it('does not notice a dropped connection', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = await start([source('31', plug)], RARELY);
    events = [];
    plug.dropConnections();
    await kasa.setState(refOf('31'), { on: true });
    expect(plug.connections).toBe(2);
    expect(events).toEqual([{ entityRefs: [refOf('31')] }]);
  });

  describe('when the answer to a command is lost', () => {
    it.each([
      ['asks, and finds that it worked', true],
      ['does not send it again if it did not', false],
    ])('%s', async (_, works) => {
      const plug = await add(sysinfo('31'));
      const kasa = await start([source('31', plug)], RARELY);
      let sent = 0;
      plug.onRequest = (request, socket) => {
        if (!request.system.set_relay_state) return undefined;
        sent++;
        if (works) plug.answer(request);
        socket.destroy();
        return 'ignore';
      };
      const outcome = await kasa.setState(refOf('31'), { on: true }).then(
        ({ on }) => (on ? 'on' : 'off'),
        (error: Error) => error.message,
      );
      expect(outcome).toMatch(works ? /^on$/ : /^Lost the connection/);
      expect(sent).toBe(1);
    });
  });

  it('says so when the device refuses', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = await start([source('31', plug)]);
    plug.onRequest = request =>
      request.system.set_relay_state && {
        raw: '{"system":{"set_relay_state":{"err_code":-3}}}',
      };
    await expect(
      kasa.setState(refOf('31'), { on: true }),
    ).rejects.toMatchObject({
      name: 'KasaCommandError',
      message: expect.stringContaining('-3'),
    });
    expect(get('31').on).toBe(false);
  });

  it('does not wait for a device that hangs', async () => {
    const hanging = await add(sysinfo('31'));
    hanging.onRequest = () => 'ignore';
    const plug = await add(sysinfo('32'));
    const kasa = await start([source('31', hanging), source('32', plug)], {
      reachable: 1,
      timeoutMs: 500,
    });
    const begin = performance.now();
    await kasa.setState(refOf('32'), { on: true });
    expect(performance.now() - begin).toBeLessThan(300);
    await waitFor(() => expect(logs.join()).toContain('it does not answer'));
  });

  it('does not repeat an answer that is not valid', async () => {
    const plug = await add(sysinfo('31'));
    plug.onRequest = () => ({ raw: `{"latitude_i":${LATITUDE},` });
    await start([source('31', plug)], { reachable: 0 });
    await waitFor(() =>
      expect(logs.join()).toContain('its answer is not valid'),
    );
    expect(logs.join()).not.toContain(String(LATITUDE));
  });

  it('stops asking', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = await start([source('31', plug)]);
    kasa.stop();
    await plug.close();
    const { connections } = plug;
    await new Promise(resolve => {
      setTimeout(resolve, 100);
    });
    expect(plug.connections).toBe(connections);
    expect(logs.filter(log => log.includes('offline'))).toEqual([]);
  });
});
