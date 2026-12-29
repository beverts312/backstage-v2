import { mockServices } from '@backstage/backend-test-utils';
import { KasaEvent } from '@beverts312/backstage-plugin-kasa-common';
import { KasaProtection } from './config';
import { KasaNetwork } from './KasaNetwork';
import { FakeKasaDevice } from './testUtils/FakeKasaDevice';
import { LATITUDE, stripSysinfo, sysinfo } from './testUtils/sysinfo';

const idOf = (stub: FakeKasaDevice) => stub.info.deviceId;

async function waitFor(check: () => unknown) {
  const deadline = Date.now() + 3_000;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
    }
  }
}

describe('KasaNetwork', () => {
  const stubs: FakeKasaDevice[] = [];
  let network: KasaNetwork | undefined;
  let events: KasaEvent[];
  let logs: string[];

  const add = async (info: Record<string, any>) => {
    const stub = await FakeKasaDevice.start(info);
    stubs.push(stub);
    return stub;
  };

  const start = (
    devices: FakeKasaDevice[],
    options: {
      protections?: KasaProtection[];
      pollIntervalMs?: number;
      timeoutMs?: number;
    } = {},
  ) => {
    const log = (message: string) => logs.push(message);
    network = new KasaNetwork({
      config: {
        addresses: devices.map(({ address }) => address),
        protections: options.protections ?? [],
        pollIntervalMs: options.pollIntervalMs ?? 20,
      },
      logger: mockServices.logger.mock({ info: log, warn: log, error: log }),
      emit: event => events.push(event),
      limits: { timeoutMs: options.timeoutMs ?? 1_000, maxRetryMs: 50 },
    });
    network.start();
    return network;
  };

  beforeEach(() => {
    events = [];
    logs = [];
  });
  afterEach(async () => {
    network?.stop();
    await Promise.all(stubs.splice(0).map(stub => stub.close()));
  });

  it('lists devices and outlets, without their location', async () => {
    const plug = await add(sysinfo('31'));
    const strip = await add(stripSysinfo('32', 2));
    const kasa = start([plug, strip]);
    const devices = await kasa.listDevices();
    expect(devices.map(({ type, name }) => [type, name])).toEqual([
      ['plug', 'Device 31'],
      ['power-strip', 'Device 32'],
      ['outlet', 'Outlet 32-1'],
      ['outlet', 'Outlet 32-2'],
    ]);
    expect(devices[3]).toMatchObject({
      stripId: idOf(strip),
      outlet: 2,
      model: 'HS300',
      protected: false,
    });
    expect(kasa.listHosts()[0]).toMatchObject({
      connection: 'connected',
      deviceId: idOf(plug),
      signalDbm: -50,
    });
    const all = JSON.stringify([devices, kasa.listHosts(), events, logs]);
    expect(all).not.toContain(String(LATITUDE));
  });

  it('follows changes made elsewhere, over one connection', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = start([plug]);
    await kasa.listDevices();
    events = [];
    plug.info = { ...plug.info, relay_state: 1 };
    await waitFor(() =>
      expect(events).toEqual([{ type: 'state', deviceIds: [idOf(plug)] }]),
    );
    expect(await kasa.getState(idOf(plug))).toEqual({
      on: true,
      reachable: true,
    });
    plug.info = { ...plug.info, alias: 'New name', rssi: -70 };
    await waitFor(() => expect(events[1]).toEqual({ type: 'devices' }));
    expect(events).toHaveLength(2);
    expect(plug.connections).toBe(1);
  });

  it('switches a plug, one outlet and a whole strip', async () => {
    const plug = await add(sysinfo('31'));
    const strip = await add(stripSysinfo('32'));
    const kasa = start([plug, strip]);
    await kasa.listDevices();
    expect(await kasa.setState(idOf(plug), { on: true })).toEqual({
      on: true,
      reachable: true,
    });
    const second = `${idOf(strip)}01`;
    await kasa.setState(second, { on: true });
    expect(strip.info.children.map((c: any) => c.state)).toEqual([0, 1, 0]);
    expect(await kasa.getState(idOf(strip))).toMatchObject({ on: true });
    // The one that is on already gets no command.
    strip.commands.length = 0;
    await kasa.setState(idOf(strip), { on: true });
    expect(strip.info.children.map((c: any) => c.state)).toEqual([1, 1, 1]);
    expect(strip.commands).toHaveLength(2);
  });

  it('dims, and turns on at the new brightness', async () => {
    const dimmer = await add(sysinfo('31', { brightness: 80 }));
    const plug = await add(sysinfo('32'));
    const kasa = start([dimmer, plug]);
    await kasa.listDevices();
    expect(await kasa.setState(idOf(dimmer), { brightness: 20 })).toEqual({
      on: true,
      brightness: 20,
      reachable: true,
    });
    expect(dimmer.commands).toEqual([
      { 'smartlife.iot.dimmer': { set_brightness: { brightness: 20 } } },
      { system: { set_relay_state: { state: 1 } } },
    ]);
    await expect(kasa.setState(idOf(plug), { brightness: 20 })).rejects.toThrow(
      'Kasa Device 32 does not support brightness',
    );
  });

  it('merges changes that are waiting', async () => {
    const dimmer = await add(sysinfo('31', { brightness: 80, relay_state: 1 }));
    const kasa = start([dimmer], { pollIntervalMs: 5_000 });
    await kasa.listDevices();
    await Promise.all(
      [10, 20, 30, 40].map(brightness =>
        kasa.setState(idOf(dimmer), { brightness }),
      ),
    );
    expect(dimmer.info.brightness).toBe(40);
    expect(dimmer.commands).toHaveLength(1);
  });

  describe('protection', () => {
    const mac = (end: string, outlet?: number) => ({
      macAddress: `00:00:5e:00:53:${end}`,
      ...(outlet && { outlet }),
    });

    it('refuses a device, or an outlet and with it the strip', async () => {
      const plug = await add(sysinfo('31'));
      const strip = await add(stripSysinfo('32'));
      const kasa = start([plug, strip], {
        protections: [mac('31'), mac('32', 2)],
      });
      const devices = await kasa.listDevices();
      expect(devices.map(device => device.protected)).toEqual([
        true, // the plug
        true, // the strip
        false,
        true,
        false,
      ]);
      for (const id of [idOf(plug), idOf(strip), `${idOf(strip)}01`]) {
        await expect(kasa.setState(id, { on: true })).rejects.toMatchObject({
          name: 'NotAllowedError',
        });
      }
      expect([...plug.commands, ...strip.commands]).toEqual([]);
      await kasa.setState(`${idOf(strip)}00`, { on: true });
      expect(strip.commands).toHaveLength(1);
    });

    it('covers the whole strip for an outlet that it lacks', async () => {
      const strip = await add(stripSysinfo('32'));
      const kasa = start([strip], { protections: [mac('32', 7)] });
      await kasa.listDevices();
      await expect(
        kasa.setState(`${idOf(strip)}00`, { on: true }),
      ).rejects.toThrow(/protected/);
      const warnings = logs.filter(log => log.includes('has outlet 7'));
      expect(warnings).toHaveLength(1);
    });

    it('covers a device without a MAC address', async () => {
      const plug = await add(sysinfo('31', { mac: undefined }));
      const kasa = start([plug], { protections: [mac('99')] });
      await kasa.listDevices();
      await expect(kasa.setState(idOf(plug), { on: true })).rejects.toThrow(
        /protected/,
      );
      expect(logs.join()).toContain('no Kasa device in kasa.hosts has that');
    });

    it('follows a device to another address, as commands do', async () => {
      const a = await add(sysinfo('31'));
      const b = await add(sysinfo('32'));
      const kasa = start([a, b], {
        protections: [mac('31')],
        pollIntervalMs: 5_000,
      });
      await kasa.listDevices();
      const [freezer, lamp] = [idOf(a), idOf(b)];
      // Nothing has noticed yet when the commands come.
      [a.info, b.info] = [b.info, a.info];
      await kasa.setState(lamp, { on: true });
      expect(a.info).toMatchObject({ deviceId: lamp, relay_state: 1 });
      expect(b.commands).toEqual([]);
      await expect(kasa.setState(freezer, { on: true })).rejects.toThrow(
        /protected/,
      );
      expect(await kasa.listDevices()).toHaveLength(2);
    });
  });

  it('does not lose a device while addresses are swapped', async () => {
    const a = await add(sysinfo('31'));
    const b = await add(sysinfo('32'));
    const kasa = start([a, b], { pollIntervalMs: 200 });
    await kasa.listDevices();
    const counts: number[] = [];
    jest.spyOn(events, 'push').mockImplementation(() => {
      kasa.listDevices().then(devices => counts.push(devices.length));
      return 0;
    });
    [a.info, b.info] = [b.info, { ...a.info, relay_state: 1 }];
    await waitFor(async () =>
      expect(await kasa.getState(idOf(b))).toMatchObject({ on: true }),
    );
    await waitFor(() => expect(counts).not.toEqual([]));
    expect(new Set(counts)).toEqual(new Set([2]));
  });

  it('never switches another device at the same address', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = start([plug], { pollIntervalMs: 5_000 });
    await kasa.listDevices();
    const id = idOf(plug);
    plug.info = sysinfo('32');
    await expect(kasa.setState(id, { on: true })).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
    expect(plug.commands).toEqual([]);
  });

  it('keeps an offline device as it was, and finds it again', async () => {
    const plug = await add(sysinfo('31', { relay_state: 1 }));
    const kasa = start([plug]);
    await kasa.listDevices();
    await plug.close();
    await waitFor(async () =>
      expect(await kasa.getState(idOf(plug))).toEqual({
        on: true,
        reachable: false,
      }),
    );
    expect(await kasa.listDevices()).toHaveLength(1);
    expect(kasa.listHosts()[0]).toMatchObject({
      connection: 'offline',
      error: expect.stringContaining('may need a TP-Link login'),
      lastSeenAt: expect.any(String),
    });
    await expect(
      kasa.setState(idOf(plug), { on: false }),
    ).rejects.toMatchObject({ name: 'ServiceUnavailableError' });
    // It is logged once, not at each attempt.
    expect(logs.filter(log => log.includes('offline'))).toHaveLength(1);
    await plug.listen();
    await waitFor(async () =>
      expect(await kasa.getState(idOf(plug))).toMatchObject({
        reachable: true,
      }),
    );
  });

  it('does not notice a dropped connection', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = start([plug], { pollIntervalMs: 5_000 });
    await kasa.listDevices();
    events = [];
    plug.dropConnections();
    await kasa.setState(idOf(plug), { on: true });
    expect(plug.connections).toBe(2);
    expect(events).toEqual([{ type: 'state', deviceIds: [idOf(plug)] }]);
  });

  describe('when the answer to a command is lost', () => {
    it.each([
      ['asks, and finds that it worked', true],
      ['does not send it again if it did not', false],
    ])('%s', async (_, works) => {
      const plug = await add(sysinfo('31'));
      const kasa = start([plug], { pollIntervalMs: 5_000 });
      await kasa.listDevices();
      let sent = 0;
      plug.onRequest = (request, socket) => {
        if (!request.system.set_relay_state) return undefined;
        sent++;
        if (works) plug.answer(request);
        socket.destroy();
        return 'ignore';
      };
      const outcome = await kasa.setState(idOf(plug), { on: true }).then(
        ({ on }) => (on ? 'on' : 'off'),
        (error: Error) => error.message,
      );
      expect(outcome).toMatch(works ? /^on$/ : /^Lost the connection/);
      expect(sent).toBe(1);
    });
  });

  it('says so when the device refuses', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = start([plug]);
    await kasa.listDevices();
    plug.onRequest = request =>
      request.system.set_relay_state && {
        raw: '{"system":{"set_relay_state":{"err_code":-3}}}',
      };
    await expect(kasa.setState(idOf(plug), { on: true })).rejects.toMatchObject(
      { name: 'KasaCommandError', message: expect.stringContaining('-3') },
    );
    expect(await kasa.getState(idOf(plug))).toMatchObject({ on: false });
  });

  it('does not wait for a device that hangs', async () => {
    const hanging = await add(sysinfo('31'));
    hanging.onRequest = () => 'ignore';
    const plug = await add(sysinfo('32'));
    const kasa = start([hanging, plug], { timeoutMs: 400 });
    await waitFor(() => expect(plug.connections).toBe(1));
    const begin = performance.now();
    await kasa.setState(idOf(plug), { on: true });
    expect(performance.now() - begin).toBeLessThan(200);
    await expect(kasa.getState('nope')).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
    await waitFor(() =>
      expect(kasa.listHosts()[0].error).toBe('it does not answer'),
    );
  });

  it('does not repeat an answer that is not valid', async () => {
    const plug = await add(sysinfo('31'));
    plug.onRequest = () => ({ raw: `{"latitude_i":${LATITUDE},` });
    const kasa = start([plug]);
    await waitFor(() =>
      expect(kasa.listHosts()[0].error).toBe('its answer is not valid'),
    );
    expect(logs.join()).not.toContain(String(LATITUDE));
  });

  it('does nothing without devices', async () => {
    const kasa = start([]);
    expect(await kasa.listDevices()).toEqual([]);
    expect(kasa.listHosts()).toEqual([]);
    await expect(kasa.getState('nope')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
  });

  it('stops asking', async () => {
    const plug = await add(sysinfo('31'));
    const kasa = start([plug]);
    await kasa.listDevices();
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
