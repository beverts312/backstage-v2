import { connect } from 'net';
import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { createUbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import { FakeUnifiConsole } from '@beverts312/backstage-plugin-ubiquiti-node/testUtils';
import { createProtectService } from '../createProtectService';
import {
  FakeProtectConsole,
  FakeProtectConsoleOptions,
} from './FakeProtectConsole';
import { FAKE_PROTECT, fakeDevices } from './fixtures';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0)) await fn();
});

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

/** The service the plugins use, reading a fake console. */
async function setup(
  options: FakeProtectConsoleOptions & { apiKey?: string } = {},
) {
  const fake = new FakeProtectConsole(options);
  const server = await fake.listen();
  const config = new ConfigReader({
    ubiquiti: {
      consoles: [
        {
          name: 'home',
          host: server.url,
          apiKey: options.apiKey ?? FAKE_PROTECT.apiKey,
        },
      ],
    },
    protect: { consoles: [{ name: 'home' }] },
  });
  const service = createProtectService({
    config,
    logger: mockServices.logger.mock(),
    retryMs: 5,
  });
  cleanup.push(
    () => service.stop(),
    () => server.close(),
  );
  const get = async (id: string) =>
    (await service.listDevices('home')).find(
      ({ deviceId }) => deviceId === id,
    )!;
  const stateOf = async (id: string) => (await get(id)).state;
  return { fake, server, service, config, get, stateOf };
}

describe('FakeProtectConsole', () => {
  it('has a recorder, four sensors, two cameras and a floodlight', async () => {
    const { service, get } = await setup();
    const devices = await service.listDevices('home');
    expect(
      devices.map(({ deviceId, type, state }) => [
        deviceId,
        type,
        state.connected,
      ]),
    ).toEqual([
      [FAKE_PROTECT.recorder, 'recorder', true],
      [FAKE_PROTECT.sensor, 'sensor', true],
      [FAKE_PROTECT.doorSensor, 'sensor', true],
      [FAKE_PROTECT.leakSensor, 'sensor', true],
      [FAKE_PROTECT.offlineSensor, 'sensor', false],
      [FAKE_PROTECT.camera, 'camera', true],
      [FAKE_PROTECT.offlineCamera, 'camera', false],
      [FAKE_PROTECT.floodlight, 'floodlight', true],
    ]);
    expect((await get(FAKE_PROTECT.sensor)).measures).toEqual([
      'temperature',
      'humidity',
      'light',
      'motion',
      'contact',
      'leak',
    ]);
    expect((await get(FAKE_PROTECT.doorSensor)).measures).toEqual(['contact']);
    expect((await get(FAKE_PROTECT.leakSensor)).measures).toEqual(['leak']);
    expect((await get(FAKE_PROTECT.offlineSensor)).state.batteryLow).toBe(true);
    expect((await get(FAKE_PROTECT.floodlight)).cameraId).toBe(
      FAKE_PROTECT.camera,
    );
    expect(new Set(devices.map(d => d.macAddress)).size).toBe(8);
  });

  it('opens doors, and changes values', async () => {
    const { fake, service, stateOf } = await setup();
    await service.listDevices('home');
    fake.setOpen(FAKE_PROTECT.doorSensor, true);
    fake.setStats(FAKE_PROTECT.sensor, { temperature: 30 });
    await eventually(async () =>
      expect(await stateOf(FAKE_PROTECT.sensor)).toMatchObject({
        temperature: 30,
        humidity: 55,
      }),
    );
    expect((await stateOf(FAKE_PROTECT.doorSensor)).contact?.open).toBe(true);
  });

  it.each(['camera', 'floodlight', 'sensor'] as const)(
    'has motion at a %s',
    async name => {
      const { fake, service, stateOf } = await setup();
      await service.listDevices('home');
      for (const detected of [true, false]) {
        fake.setMotion(FAKE_PROTECT[name], detected, 'smartDetectZone');
        await eventually(async () =>
          expect((await stateOf(FAKE_PROTECT[name])).motion).toEqual({
            detected,
            lastDetectedAt: expect.any(String),
          }),
        );
      }
    },
  );

  it('has a leak that ends', async () => {
    const { fake, service, stateOf } = await setup();
    await service.listDevices('home');
    for (const detected of [true, false]) {
      fake.setLeak(FAKE_PROTECT.leakSensor, detected);
      await eventually(async () =>
        expect((await stateOf(FAKE_PROTECT.leakSensor)).leak?.detected).toBe(
          detected,
        ),
      );
    }
  });

  it('renames, adds and removes devices', async () => {
    const { fake, service, get } = await setup();
    await service.listDevices('home');
    fake.update(FAKE_PROTECT.camera, { name: 'Pond' });
    fake.add({ ...fakeDevices()[2], id: 'new', name: 'Shed door' });
    fake.remove(FAKE_PROTECT.floodlight);
    await eventually(async () =>
      expect(await get(FAKE_PROTECT.floodlight)).toBeUndefined(),
    );
    expect((await get(FAKE_PROTECT.camera)).name).toBe('Pond');
    expect((await get('new')).name).toBe('Shed door');
    // Each fake has its own copy.
    const other = await setup();
    expect((await other.get(FAKE_PROTECT.camera)).name).toBe(
      'Back yard camera',
    );
  });

  it('drops the connection, and goes offline', async () => {
    const { fake, service } = await setup();
    await service.listDevices('home');
    const connected: boolean[] = [];
    service.subscribe(event => {
      if (event.type === 'connection') connected.push(event.connected);
    });
    fake.dropConnections('events');
    await eventually(() => expect(connected).toEqual([false, true]));
    fake.setOnline(false);
    await eventually(() =>
      expect(service.listConsoles()[0].connection).toBe('offline'),
    );
    fake.setOnline(true);
    await eventually(() =>
      expect(service.listConsoles()[0].connection).toBe('connected'),
    );
  });

  it('has drawn snapshots, except of some cameras', async () => {
    const { fake, service } = await setup();
    const camera = { console: 'home', deviceId: FAKE_PROTECT.camera };
    const snapshot = await service.getSnapshot(camera);
    expect(snapshot?.contentType).toBe('image/jpeg');
    expect(snapshot?.data.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    fake.disableSnapshots(FAKE_PROTECT.camera);
    expect(await service.getSnapshot(camera)).toBeUndefined();
    expect(
      await service.getSnapshot({
        ...camera,
        deviceId: FAKE_PROTECT.offlineCamera,
      }),
    ).toBeUndefined();
  });

  it('changes by itself, except for what was changed by hand', async () => {
    const { fake, service, stateOf } = await setup({ driftEveryMs: 5 });
    await service.listDevices('home');
    fake.setStats(FAKE_PROTECT.sensor, { temperature: 30 });
    const motion: unknown[] = [];
    service.subscribe(async () =>
      motion.push((await stateOf(FAKE_PROTECT.camera)).motion?.detected),
    );
    await eventually(() =>
      expect(motion).toEqual(expect.arrayContaining([true, false])),
    );
    expect((await stateOf(FAKE_PROTECT.sensor)).temperature).toBe(30);

    const other = await setup({ driftEveryMs: 5 });
    await eventually(async () =>
      expect((await other.stateOf(FAKE_PROTECT.sensor)).temperature).not.toBe(
        21.5,
      ),
    );
    expect((await other.stateOf(FAKE_PROTECT.doorSensor)).contact?.open).toBe(
      false,
    );
  });

  it('is one console with a fake of UniFi Network', async () => {
    const { service, config } = await setup({
      beside: new FakeUnifiConsole().handler,
    });
    const ubiquiti = createUbiquitiService({
      config,
      logger: mockServices.logger.mock(),
    });
    cleanup.unshift(() => ubiquiti.stop());
    expect(await ubiquiti.listSites('home')).toHaveLength(2);
    expect(await service.listDevices('home')).toHaveLength(8);
  });

  it('survives a client that resets a WebSocket that it refuses', async () => {
    const { server } = await setup();
    const { port } = new URL(server.url);
    const [path] = FakeProtectConsole.socketPaths;
    for (let i = 0; i < 20; i++) {
      const socket = connect(Number(port), '127.0.0.1');
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
      );
      await new Promise(resolve => socket.once('data', resolve));
      socket.resetAndDestroy();
    }
    const response = await fetch(server.url);
    expect(response.status).toBe(404);
  });

  it('refuses a wrong API key, and to be changed over the API', async () => {
    const { service, server } = await setup({ apiKey: 'wrong' });
    await expect(service.listDevices('home')).rejects.toThrow(
      /refused the API key/,
    );
    const response = await fetch(
      `${server.url}/proxy/protect/integration/v1/cameras`,
      { method: 'POST', headers: { 'x-api-key': FAKE_PROTECT.apiKey } },
    );
    expect(response.status).toBe(405);
  });
});
