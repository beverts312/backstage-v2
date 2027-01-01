import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  createProtectService,
  ProtectDevice,
} from '@beverts312/backstage-plugin-protect-node';
import {
  FAKE_PROTECT,
  FakeProtectConsole,
} from '@beverts312/backstage-plugin-protect-node/testUtils';
import { DeviceProviderEvent } from '@beverts312/backstage-plugin-smart-home-node';
import { createProtectDeviceProvider } from './createProtectDeviceProvider';
import { toDiagnostics, toReadings } from './toState';

const id = (name: keyof typeof FAKE_PROTECT, console = 'home') =>
  `${console}/${FAKE_PROTECT[name]}`;

describe('createProtectDeviceProvider', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  async function start(fakes: Record<string, FakeProtectConsole>) {
    const consoles = [];
    for (const [name, fake] of Object.entries(fakes)) {
      const server = await fake.listen();
      cleanups.push(() => server.close());
      consoles.push({ name, host: server.url, apiKey: FAKE_PROTECT.apiKey });
    }
    const logger = mockServices.logger.mock();
    const protect = createProtectService({
      config: new ConfigReader({ protect: { consoles } }),
      logger,
      retryMs: 5,
    });
    cleanups.push(() => protect.stop());
    const provider = createProtectDeviceProvider({ logger, protect });
    const events: DeviceProviderEvent[] = [];
    cleanups.push(provider.subscribe!(event => events.push(event)));
    const known = async (deviceId: string) =>
      (await provider.readings!.getKnownReadings()).get(deviceId);
    /** The last that was pushed of a device. */
    const pushed = (deviceId: string) =>
      events
        .flatMap(event =>
          event.type === 'readings' ? event.readings.get(deviceId) ?? [] : [],
        )
        .at(-1);
    /** Who is told, other than by readings. */
    const told = () =>
      events.flatMap(event =>
        event.type === 'state' ? [[event.capabilities, event.deviceIds]] : [],
      );
    const connected = (count = consoles.length) =>
      eventually(() =>
        expect(
          protect.listConsoles().filter(c => c.connection === 'connected'),
        ).toHaveLength(count),
      );
    return { connected, events, known, protect, provider, pushed, told };
  }

  async function eventually(check: () => unknown) {
    const deadline = Date.now() + 4000;
    for (;;) {
      try {
        await check();
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 5));
      }
    }
  }

  it('has every device, with what it can do and how it is', async () => {
    const { connected, provider } = await start({
      home: new FakeProtectConsole(),
    });
    await connected();
    const devices = await provider.listDevices();
    expect(
      devices.map(({ type, capabilities }) => [
        type,
        Object.keys(capabilities).join(),
      ]),
    ).toEqual([
      ['recorder', ''],
      ['sensor', 'sensor'],
      ['sensor', 'sensor'],
      ['sensor', 'sensor'],
      ['sensor', 'sensor'],
      ['camera', 'sensor,camera'],
      ['camera', 'sensor,camera'],
      ['floodlight', 'sensor'],
    ]);
    expect(provider.getStatus()).toBe('ok');
    expect(provider.setState).toBeUndefined();
    expect(provider.camera!.live).toBeUndefined();

    const states = await provider.getStates([
      id('sensor'),
      id('camera'),
      id('offlineCamera'),
      id('recorder'),
      'home/none',
    ]);
    const lastSeenAt = expect.any(String);
    expect(Object.fromEntries(states)).toEqual({
      [id('sensor')]: {
        reachable: true,
        diagnostics: {
          lastSeenAt,
          batteryPercent: expect.any(Number),
          mountedOn: 'window',
        },
      },
      // Without its motion, which not everyone who may see cameras may see.
      [id('camera')]: {
        reachable: true,
        camera: {},
        diagnostics: { lastSeenAt },
      },
      [id('offlineCamera')]: { reachable: false, camera: {}, diagnostics: {} },
      [id('recorder')]: { reachable: true, diagnostics: { lastSeenAt } },
    });
  });

  it('pushes a door that opens and motion at a camera, without a request', async () => {
    const fake = new FakeProtectConsole();
    const { connected, pushed } = await start({ home: fake });
    await connected();
    const requests = fake.requests.length;
    fake.setOpen(FAKE_PROTECT.doorSensor, true);
    fake.setMotion(FAKE_PROTECT.camera, true);
    await eventually(() => {
      expect(pushed(id('doorSensor'))).toMatchObject({
        reachable: true,
        readings: { contact: { open: true } },
      });
      expect(pushed(id('camera'))!.readings.motion?.detected).toBe(true);
    });
    expect(fake.requests).toHaveLength(requests);
  });

  it('tells who may see cameras only of their status, and not of motion', async () => {
    const fake = new FakeProtectConsole();
    const { connected, events, pushed, told } = await start({ home: fake });
    await connected();
    await eventually(() => expect(told()).toHaveLength(2));
    events.length = 0;

    fake.setMotion(FAKE_PROTECT.camera, true);
    fake.setMotion(FAKE_PROTECT.floodlight, true);
    await eventually(() =>
      expect(pushed(id('floodlight'))!.readings.motion?.detected).toBe(true),
    );
    expect(told()).toEqual([]);

    fake.update(FAKE_PROTECT.camera, { state: 'DISCONNECTED' });
    fake.update(FAKE_PROTECT.sensor, { batteryStatus: { percentage: 3 } });
    await eventually(() =>
      expect(told()).toEqual([
        [['camera'], [id('camera')]],
        [['sensor'], [id('sensor')]],
      ]),
    );
  });

  it('confirms readings that stay the same, only while connected', async () => {
    const fake = new FakeProtectConsole();
    const { connected, known } = await start({ home: fake });
    await connected();
    const timeOf = async () =>
      (await known(id('sensor')))!.readings.temperature!.observedAt;
    const first = await timeOf();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(Date.parse(await timeOf())).toBeGreaterThan(Date.parse(first));

    fake.update(FAKE_PROTECT.sensor, { state: 'DISCONNECTED' });
    await eventually(async () =>
      expect((await known(id('sensor')))!.reachable).toBe(false),
    );
    const last = await timeOf();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(await timeOf()).toBe(last);
    // It wasn't connected since the start, so nobody knows how old these are.
    expect(await known(id('offlineSensor'))).toEqual({
      reachable: false,
      readings: {},
    });
  });

  it('says nothing about motion at cameras while the events are missed', async () => {
    const fake = new FakeProtectConsole();
    const { connected, known } = await start({ home: fake });
    await connected();
    expect((await known(id('camera')))!.readings.motion?.detected).toBe(false);
    fake.setOnline(false);
    await eventually(async () =>
      expect(await known(id('camera'))).toEqual({
        reachable: false,
        readings: {},
      }),
    );
    // Those of a sensor are what they last were.
    expect((await known(id('doorSensor')))!.readings.contact?.open).toBe(false);
    fake.setOnline(true);
    await eventually(async () =>
      expect((await known(id('camera')))!.readings.motion?.detected).toBe(
        false,
      ),
    );
  });

  it('goes on with the other consoles while one is offline', async () => {
    const cabin = new FakeProtectConsole();
    const { connected, known, provider } = await start({
      home: new FakeProtectConsole(),
      cabin,
    });
    await connected();
    cabin.setOnline(false);
    await eventually(() => expect(provider.getStatus()).toBe('partial'));
    expect(await provider.listDevices()).toHaveLength(16);
    expect((await known(id('sensor')))!.reachable).toBe(true);
    expect((await known(id('sensor', 'cabin')))!.reachable).toBe(false);
  });

  it('has the devices of one console if another was never reached', async () => {
    const cabin = new FakeProtectConsole();
    cabin.setOnline(false);
    const { connected, provider } = await start({
      home: new FakeProtectConsole(),
      cabin,
    });
    await connected(1);
    expect(await provider.listDevices()).toHaveLength(8);
    expect(provider.getStatus()).toBe('partial');
  });

  it('fails if no console was ever reached', async () => {
    const home = new FakeProtectConsole();
    home.setOnline(false);
    const { provider, protect } = await start({ home });
    await eventually(() =>
      expect(protect.listConsoles()[0].connection).toBe('offline'),
    );
    expect(provider.getStatus()).toBe('unavailable');
    // So the last readings stay, and what isn't known isn't said to be gone.
    for (const ask of [
      () => provider.listDevices(),
      () => provider.readings!.getKnownReadings(),
    ]) {
      await expect(ask()).rejects.toThrow(
        expect.objectContaining({ name: 'ServiceUnavailableError' }),
      );
    }
  });

  it('leaves out a sensor without a measure, which anyone could see', async () => {
    const fake = new FakeProtectConsole();
    fake.update(FAKE_PROTECT.doorSensor, { mountType: 'none' });
    const { connected, provider } = await start({ home: fake });
    await connected();
    const devices = await provider.listDevices();
    expect(devices).toHaveLength(7);
    expect(devices.map(({ deviceId }) => deviceId)).not.toContain(
      id('doorSensor'),
    );
  });

  it('tells of devices that are added and removed, until it is stopped', async () => {
    const fake = new FakeProtectConsole();
    const { connected, events, provider } = await start({ home: fake });
    await connected();
    events.length = 0;
    fake.remove(FAKE_PROTECT.floodlight);
    await eventually(() => expect(events).toContainEqual({ type: 'devices' }));
    expect(await provider.listDevices()).toHaveLength(7);

    const other: DeviceProviderEvent[] = [];
    provider.subscribe!(event => other.push(event))();
    events.length = 0;
    fake.setOpen(FAKE_PROTECT.doorSensor, true);
    await eventually(() => expect(events).not.toEqual([]));
    expect(other).toEqual([]);
  });

  it('takes a snapshot, if the camera has any', async () => {
    const fake = new FakeProtectConsole();
    const { connected, provider } = await start({ home: fake });
    await connected();
    expect(await provider.camera!.getSnapshot(id('camera'))).toEqual({
      contentType: 'image/jpeg',
      data: expect.any(Buffer),
      takenAt: expect.any(Date),
    });
    fake.disableSnapshots(FAKE_PROTECT.camera);
    expect(await provider.camera!.getSnapshot(id('camera'))).toBeUndefined();
    await expect(
      provider.camera!.getSnapshot(id('sensor')),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
  });

  it('says that a camera is offline, without asking for a snapshot', async () => {
    const fake = new FakeProtectConsole();
    const { connected, provider } = await start({ home: fake });
    await connected();
    const offline = {
      name: 'DeviceError',
      message: 'The camera is offline',
      status: 503,
    };
    await expect(
      provider.camera!.getSnapshot(id('offlineCamera')),
    ).rejects.toMatchObject(offline);
    fake.setOnline(false);
    await connected(0);
    await expect(
      provider.camera!.getSnapshot(id('camera')),
    ).rejects.toMatchObject(offline);
    expect(fake.requests.join()).not.toContain('snapshot');
  });
});

describe('what is known of a device', () => {
  const device: ProtectDevice = {
    console: 'home',
    deviceId: 'a',
    type: 'sensor',
    name: 'Door',
    measures: ['temperature', 'motion', 'contact', 'leak'],
    state: { connected: true },
    observedAt: '2026-12-31T00:00:00.000Z',
  };

  it('leaves out what is not known, but not a zero', () => {
    expect(toReadings(device)).toEqual({});
    const observedAt = device.observedAt!;
    const state = {
      connected: true,
      temperature: 0,
      contact: { open: false },
      leak: { detected: true, lastDetectedAt: observedAt },
    };
    expect(toReadings({ ...device, state })).toEqual({
      temperature: { value: 0, observedAt },
      contact: { open: false, observedAt },
      leak: { detected: true, lastDetectedAt: observedAt, observedAt },
    });
    expect(toReadings({ ...device, state, observedAt: undefined })).toEqual({});
  });

  it.each([
    ['door', 'door'],
    ['garage', 'garage-door'],
    ['none', undefined],
    ['toString', undefined],
  ])('says what one with the mount %s is on', (mountType, mountedOn) => {
    expect(toDiagnostics({ ...device, mountType }).mountedOn).toBe(mountedOn);
  });

  it('says that it was tampered with', () => {
    const state = { connected: true, tamperedAt: device.observedAt };
    expect(toDiagnostics({ ...device, state })).toMatchObject({
      isTampered: true,
      tamperedAt: device.observedAt,
    });
    expect(toDiagnostics(device)).not.toHaveProperty('isTampered');
  });
});
