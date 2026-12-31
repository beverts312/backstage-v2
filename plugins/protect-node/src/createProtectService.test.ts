import { ConfigReader } from '@backstage/config';
import {
  mockServices,
  ServiceFactoryTester,
} from '@backstage/backend-test-utils';
import {
  API_KEY,
  CAMERA,
  JPEG,
  LIGHT,
  SENSOR,
  StubConsole,
} from './__testUtils__/StubConsole';
import { createProtectService } from './createProtectService';
import { protectServiceRef } from './serviceRef';
import { ProtectEvent, ProtectService } from './types';

const NOW = 1_750_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();

async function eventually(check: () => void | Promise<void>) {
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

describe('ProtectService', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  let stub: StubConsole;
  let logger: ReturnType<typeof mockServices.logger.mock>;
  beforeEach(async () => {
    logger = mockServices.logger.mock();
    stub = new StubConsole();
    await stub.start();
    cleanups.push(() => stub.stop());
  });

  function connect(others: object[] = []) {
    const protect = createProtectService({
      logger,
      retryMs: 5,
      config: new ConfigReader({
        protect: {
          consoles: [
            { name: 'home', host: stub.url, apiKey: API_KEY },
            ...others,
          ],
        },
      } as any),
    });
    cleanups.push(() => protect.stop());
    const events: ProtectEvent[] = [];
    protect.subscribe(event => events.push(event));
    return { protect, events };
  }

  const get = async (protect: ProtectService, id: string) =>
    (await protect.listDevices('home')).find(
      ({ deviceId }) => deviceId === id,
    )!;
  const stateOf = async (protect: ProtectService, id = SENSOR.id) =>
    (await get(protect, id)).state;
  const connection = (protect: ProtectService) =>
    protect.listConsoles()[0].connection;

  it('lists the devices with their state', async () => {
    const { protect } = connect();
    const devices = await protect.listDevices('home');
    expect(devices).toEqual([
      {
        console: 'home',
        deviceId: 'nvr1',
        type: 'recorder',
        name: 'Home',
        model: 'UDR7',
        macAddress: '00:00:5e:00:53:01',
        measures: [],
        state: { connected: true },
        observedAt: expect.any(String),
      },
      {
        console: 'home',
        deviceId: 'sensor1',
        type: 'sensor',
        name: 'Front door',
        model: 'UP Sense',
        macAddress: '00:00:5e:00:53:41',
        measures: [
          'temperature',
          'humidity',
          'light',
          'motion',
          'contact',
          'leak',
        ],
        mountType: 'door',
        state: {
          connected: true,
          temperature: 20.5,
          humidity: 40,
          light: 0,
          motion: { detected: false },
          contact: { open: false, lastChangedAt: iso(1_700_000_000_000) },
          leak: { detected: false },
          batteryPercent: 80,
          batteryLow: false,
        },
        observedAt: expect.any(String),
      },
      {
        console: 'home',
        deviceId: 'cam1',
        type: 'camera',
        name: 'Yard',
        model: 'G5 Bullet',
        macAddress: '00:00:5e:00:53:21',
        measures: ['motion'],
        state: { connected: true, motion: { detected: false } },
        observedAt: expect.any(String),
      },
      {
        console: 'home',
        deviceId: 'light1',
        type: 'floodlight',
        name: 'Garage light',
        model: 'UP FloodLight',
        macAddress: '00:00:5e:00:53:31',
        measures: ['motion'],
        cameraId: 'cam1',
        state: { connected: true, motion: { detected: false } },
        observedAt: expect.any(String),
      },
    ]);
    expect(protect.listConsoles()).toEqual([
      { name: 'home', connection: 'connected', version: '7.4.119' },
    ]);
  });

  it('leaves out what is null, turned off or not supported', async () => {
    stub.sensors = [
      {
        ...SENSOR,
        mountType: 'none',
        stats: { temperature: { value: null }, humidity: { value: 40 } },
        humiditySettings: { isEnabled: false },
        motionSettings: { isEnabled: false },
        leakSettings: { isInternalEnabled: false, isExternalEnabled: false },
      },
      {
        ...SENSOR,
        id: 'sensor2',
        isOpened: null,
        featureFlags: { open: { channelCount: 1 } },
      },
    ];
    const { protect } = connect();
    const battery = { batteryPercent: 80, batteryLow: false };
    expect(await stateOf(protect)).toEqual({ connected: true, ...battery });
    const door = await get(protect, 'sensor2');
    expect(door.measures).toEqual(['contact']);
    expect(door.state).toEqual({ connected: true, ...battery });
  });

  it('merges partial changes, for one or several devices', async () => {
    stub.sensors = [SENSOR, { ...SENSOR, id: 'sensor2', name: 'Window' }];
    const { protect, events } = connect();
    await protect.listDevices('home');
    events.length = 0;

    stub.update({
      id: 'sensor1',
      modelKey: 'sensor',
      isOpened: true,
      openStatusChangedAt: NOW,
      stats: { temperature: { value: 21 } },
      somethingNew: { a: 1 },
    });
    await eventually(async () =>
      expect(await stateOf(protect)).toMatchObject({
        contact: { open: true, lastChangedAt: iso(NOW) },
        temperature: 21,
        humidity: 40,
      }),
    );
    expect(events).toEqual([
      { type: 'state', console: 'home', deviceIds: ['sensor1'] },
    ]);

    // One change for several IDs, and several changes in one message.
    stub.update({
      id: ['sensor1', 'sensor2'],
      modelKey: 'sensor',
      state: 'DISCONNECTED',
    });
    await eventually(async () =>
      expect((await stateOf(protect, 'sensor2')).connected).toBe(false),
    );
    expect((await stateOf(protect)).connected).toBe(false);
    stub.send('devices', {
      type: 'update',
      item: [
        { id: 'sensor1', modelKey: 'sensor', state: 'CONNECTED' },
        { id: 'sensor2', modelKey: 'sensor', name: 'Back window' },
      ],
    });
    await eventually(async () =>
      expect((await get(protect, 'sensor2')).name).toBe('Back window'),
    );
    expect((await stateOf(protect)).connected).toBe(true);
    expect(events).toContainEqual({ type: 'devices', console: 'home' });
  });

  it('follows devices that are added and removed', async () => {
    const { protect, events } = connect();
    await protect.listDevices('home');
    events.length = 0;
    stub.send('devices', { type: 'add', item: { ...SENSOR, id: 'new' } });
    await eventually(async () =>
      expect(await get(protect, 'new')).toBeDefined(),
    );
    stub.send('devices', {
      type: 'remove',
      item: { id: 'new', modelKey: 'sensor' },
    });
    await eventually(async () =>
      expect(await get(protect, 'new')).toBeUndefined(),
    );
    expect(events.filter(({ type }) => type === 'devices')).toHaveLength(2);
  });

  it('tells nothing when nothing is different', async () => {
    const { protect, events } = connect();
    await protect.listDevices('home');
    events.length = 0;
    stub.update({ id: 'cam1', modelKey: 'camera', state: 'CONNECTED' });
    stub.update({ id: 'light1', modelKey: 'light', isPirMotionDetected: true });
    await eventually(() => expect(events).not.toEqual([]));
    expect(events).toEqual([
      { type: 'state', console: 'home', deviceIds: ['light1'] },
    ]);
  });

  it('ignores what it does not know, and stays connected', async () => {
    const { protect, events } = connect();
    await protect.listDevices('home');
    events.length = 0;
    for (const path of ['devices', 'events'] as const) {
      for (const message of [
        'not json',
        'null',
        '[]',
        {},
        { type: 'update', item: null },
        { type: 'other', item: { id: 'cam1' } },
        { type: 'update', item: { id: 'unknown', modelKey: 'sensor' } },
        { type: 'add', item: { id: 'siren1', modelKey: 'siren' } },
        { type: 'add', item: { id: 'e9', type: 'nfcCardScanned', device: 1 } },
      ]) {
        stub.send(path, message);
      }
    }
    stub.update({ id: 'sensor1', modelKey: 'sensor', isOpened: true });
    await eventually(async () =>
      expect((await stateOf(protect)).contact?.open).toBe(true),
    );
    expect(events).toEqual([
      { type: 'state', console: 'home', deviceIds: ['sensor1'] },
    ]);
    expect(await protect.listDevices('home')).toHaveLength(4);
  });

  it.each(['motion', 'smartDetectZone'])(
    'remembers motion of cameras from %s events',
    async type => {
      const { protect } = connect();
      await protect.listDevices('home');
      const event = {
        id: 'e1',
        type,
        device: 'cam1',
        start: NOW,
        smartDetectTypes: ['person'],
      };
      stub.event(event);
      await eventually(async () =>
        expect(await stateOf(protect, 'cam1')).toEqual({
          connected: true,
          motion: { detected: true, lastDetectedAt: iso(NOW) },
        }),
      );
      stub.event({ ...event, end: NOW + 9000 }, 'update');
      await eventually(async () =>
        expect((await stateOf(protect, 'cam1')).motion).toEqual({
          detected: false,
          lastDetectedAt: iso(NOW + 9000),
        }),
      );
    },
  );

  describe('leaks', () => {
    const leak = { id: 'l1', type: 'sensorWaterLeak', device: 'sensor1' };
    const at = (time: number | null) => ({
      id: 'sensor1',
      modelKey: 'sensor',
      leakDetectedAt: time,
    });

    it('starts and ends with the event', async () => {
      const { protect } = connect();
      await protect.listDevices('home');
      stub.event({ ...leak, start: NOW });
      stub.update(at(NOW));
      await eventually(async () =>
        expect((await stateOf(protect)).leak?.detected).toBe(true),
      );
      stub.event({ ...leak, start: NOW, end: NOW + 1000 }, 'update');
      await eventually(async () =>
        expect((await stateOf(protect)).leak).toEqual({
          detected: false,
          lastDetectedAt: iso(NOW + 1000),
        }),
      );
    });

    it('shows a new leak without an event, until its time is cleared', async () => {
      const { protect } = connect();
      await protect.listDevices('home');
      stub.update(at(NOW));
      await eventually(async () =>
        expect((await stateOf(protect)).leak?.detected).toBe(true),
      );
      stub.update(at(null));
      await eventually(async () =>
        expect((await stateOf(protect)).leak).toEqual({ detected: false }),
      );
    });

    it('does not say that it is dry if there was a leak before the start', async () => {
      stub.sensors = [{ ...SENSOR, leakDetectedAt: NOW }];
      const { protect } = connect();
      expect((await stateOf(protect)).leak).toBeUndefined();
    });

    it('is still there after reconnecting', async () => {
      const { protect, events } = connect();
      await protect.listDevices('home');
      stub.event({ ...leak, start: NOW });
      stub.sensors = [{ ...SENSOR, leakDetectedAt: NOW }];
      await eventually(async () =>
        expect((await stateOf(protect)).leak?.detected).toBe(true),
      );
      events.length = 0;
      stub.drop('events');
      // Not by asking for the status, as it can be connected again before that.
      await eventually(() =>
        expect(
          events.flatMap(event =>
            event.type === 'connection' ? [event.connected] : [],
          ),
        ).toEqual([false, true]),
      );
      expect((await stateOf(protect)).leak?.detected).toBe(true);
    });
  });

  it('does not lose a change that comes while it reads the lists', async () => {
    let sent = false;
    stub.beforeLists = () => {
      if (!sent) {
        sent = true;
        stub.update({ id: 'sensor1', modelKey: 'sensor', isOpened: true });
        stub.event({ id: 'e1', type: 'motion', device: 'cam1', start: NOW });
      }
      // Lets the messages arrive first.
      return new Promise(resolve => setTimeout(resolve, 50));
    };
    const { protect } = connect();
    expect((await stateOf(protect)).contact?.open).toBe(true);
    expect((await stateOf(protect, 'cam1')).motion?.detected).toBe(true);
  });

  it.each(['devices', 'events'] as const)(
    'reads everything again after losing the %s',
    async path => {
      const { protect, events } = connect();
      await protect.listDevices('home');
      stub.event({ id: 'e1', type: 'motion', device: 'cam1', start: NOW });
      await eventually(async () =>
        expect((await stateOf(protect, 'cam1')).motion?.detected).toBe(true),
      );
      events.length = 0;
      let answer: () => void;
      const answered = new Promise<void>(resolve => {
        answer = resolve;
      });
      stub.beforeLists = () => answered;
      stub.sensors = [{ ...SENSOR, name: 'Renamed', isOpened: true }];
      stub.drop(path);

      await eventually(() =>
        expect(events).toContainEqual({
          type: 'connection',
          console: 'home',
          connected: false,
        }),
      );
      // Motion can be missed now, so nothing is said about it.
      expect(await stateOf(protect, 'cam1')).toEqual({ connected: false });
      expect(await get(protect, 'sensor1')).toMatchObject({
        observedAt: expect.any(String),
        state: { connected: false, contact: { open: false } },
      });

      answer!();
      await eventually(() => expect(connection(protect)).toBe('connected'));
      expect(await get(protect, 'sensor1')).toMatchObject({
        name: 'Renamed',
        state: { connected: true, contact: { open: true } },
      });
      expect((await stateOf(protect, 'cam1')).motion).toEqual({
        detected: false,
        lastDetectedAt: iso(NOW),
      });
    },
  );

  it('starts with a console that is offline, and connects later', async () => {
    await stub.stop();
    const { protect } = connect();
    await expect(protect.listDevices('home')).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringContaining("'home' is offline"),
    });
    expect(protect.listConsoles()[0]).toMatchObject({
      connection: 'offline',
      error: expect.any(String),
    });
    await stub.start();
    await eventually(() => expect(connection(protect)).toBe('connected'));
    expect(await protect.listDevices('home')).toHaveLength(4);
  });

  it('has no time for a device that was never connected', async () => {
    stub.sensors = [{ ...SENSOR, state: 'DISCONNECTED' }];
    const { protect } = connect();
    expect(await get(protect, 'sensor1')).not.toHaveProperty('observedAt');
  });

  it('is not affected by another console', async () => {
    const { protect } = connect([
      { name: 'cabin', host: stub.url, apiKey: 'wrong' },
    ]);
    expect(await protect.listDevices('home')).toHaveLength(4);
    await expect(protect.listDevices('cabin')).rejects.toThrow(
      /refused the API key/,
    );
    await expect(protect.listDevices('other')).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    expect(connection(protect)).toBe('connected');
  });

  it('logs an error for an old version', async () => {
    stub.version = '7.1.5';
    const { protect } = connect();
    await protect.listDevices('home');
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('Protect 7.1.5, which is too old'),
    );
  });

  describe('getSnapshot', () => {
    const camera = { console: 'home', deviceId: CAMERA.id };

    it('gets an image, which is the only request', async () => {
      const { protect } = connect();
      await protect.listDevices('home');
      stub.requests.length = 0;
      await protect.listDevices('home');
      expect(await protect.getSnapshot(camera)).toEqual({
        data: JPEG,
        contentType: 'image/jpeg',
      });
      expect(stub.requests).toEqual(['/cameras/cam1/snapshot']);
    });

    it('asks for the best that the camera has', async () => {
      stub.cameras = [
        { ...CAMERA, featureFlags: { supportFullHdSnapshot: true } },
      ];
      const { protect } = connect();
      await protect.getSnapshot(camera);
      expect(stub.requests).toContain(
        '/cameras/cam1/snapshot?highQuality=true',
      );
    });

    it('has none for a camera that the console gets none from', async () => {
      stub.snapshot = { status: 500 };
      const { protect } = connect();
      expect(await protect.getSnapshot(camera)).toBeUndefined();
    });

    it.each([
      { type: 'text/html', body: JPEG },
      { type: 'image/jpeg', body: Buffer.from('<html>') },
      { type: 'image/jpeg', body: Buffer.alloc(0) },
    ])('refuses anything else than a JPEG: %j', async answer => {
      stub.snapshot = { status: 200, ...answer };
      const { protect } = connect();
      await expect(protect.getSnapshot(camera)).rejects.toThrow(/not a JPEG/);
    });

    it.each([LIGHT.id, '../sensors'])('asks nothing for %s', async deviceId => {
      const { protect } = connect();
      await expect(
        protect.getSnapshot({ console: 'home', deviceId }),
      ).rejects.toMatchObject({ name: 'NotFoundError' });
      expect(stub.requests.join()).not.toContain('snapshot');
    });
  });

  it('never logs the API key, or what happens at home', async () => {
    const { protect } = connect();
    await protect.listDevices('home');
    stub.send('events', 'broken {"device":"cam1"}');
    await stub.stop();
    await eventually(() => expect(connection(protect)).toBe('offline'));
    const logged = JSON.stringify(
      [logger.debug, logger.info, logger.warn, logger.error].map(
        level => level.mock.calls,
      ),
    );
    expect(logged).toContain('offline');
    expect(logged).not.toContain(API_KEY);
    expect(logged).not.toContain('cam1');
    expect(JSON.stringify(protect.listConsoles())).not.toContain(API_KEY);
  });

  it('is a service that does nothing without config', async () => {
    const protect = await ServiceFactoryTester.from(
      // The default factory of the ref
      (await (protectServiceRef as any).__defaultFactory(
        protectServiceRef,
      )) as any,
      { dependencies: [mockServices.rootConfig.factory({ data: {} })] },
    ).getSubject();
    expect((protect as ProtectService).listConsoles()).toEqual([]);
  });
});
