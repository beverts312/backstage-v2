import { mockServices } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { createProtectService } from '@beverts312/backstage-plugin-protect-node';
import {
  FAKE_PROTECT,
  FakeProtectConsole,
} from '@beverts312/backstage-plugin-protect-node/testUtils';
import { getDeviceSpec } from '@beverts312/backstage-plugin-smart-home-common';
import { createProtectEntityProvider } from './createProtectEntityProvider';

const RECORDER = `device:default/protect-recorder-${FAKE_PROTECT.recorder}`;

describe('createProtectEntityProvider', () => {
  const cleanups: Array<() => unknown> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  let fake: FakeProtectConsole;
  let logger: ReturnType<typeof mockServices.logger.mock>;
  beforeEach(() => {
    fake = new FakeProtectConsole();
    logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
  });

  async function start() {
    const server = await fake.listen();
    cleanups.push(() => server.close());
    const protect = createProtectService({
      config: new ConfigReader({
        protect: {
          consoles: [
            { name: 'home', host: server.url, apiKey: FAKE_PROTECT.apiKey },
          ],
        },
      }),
      logger,
      retryMs: 5,
    });
    cleanups.push(() => protect.stop());
    const provider = createProtectEntityProvider({
      console: 'home',
      protect,
      logger,
      owner: 'group:default/home',
      taskRunner: { run: async () => {} },
      settleMs: 1,
    });
    cleanups.push(() => provider.stop());
    const applyMutation = jest.fn(async (_mutation: any) => {});
    await provider.connect({ applyMutation, refresh: async () => {} });
    const entities = (): Entity[] =>
      applyMutation.mock.lastCall![0].entities.map((item: any) => item.entity);
    const get = (id: string) =>
      entities().find(({ metadata }) => metadata.name.endsWith(id))!;
    return { applyMutation, entities, get, protect, provider };
  }

  async function eventually(check: () => void) {
    const deadline = Date.now() + 4000;
    for (;;) {
      try {
        check();
        return;
      } catch (error) {
        if (Date.now() > deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 5));
      }
    }
  }

  it('provides a valid entity for each device', async () => {
    const { applyMutation, entities, get, provider } = await start();
    await provider.sync();
    const [mutation] = applyMutation.mock.lastCall!;
    expect(mutation.type).toBe('full');
    expect(mutation.entities[0].locationKey).toBe('protect:home');
    expect(entities()).toHaveLength(8);
    for (const entity of entities()) {
      expect(getDeviceSpec(entity)).toMatchObject({ success: true });
    }
    // All of it, so nothing about its state.
    expect(get(FAKE_PROTECT.camera)).toEqual({
      apiVersion: 'smart-home.beverts312.io/v1alpha1',
      kind: 'Device',
      metadata: {
        name: `protect-camera-${FAKE_PROTECT.camera}`,
        title: 'Back yard camera',
        description: 'UniFi Protect camera',
        annotations: {
          'ubiquiti.beverts312.io/client-mac': '00:00:5e:00:53:51',
          'backstage.io/managed-by-location': 'protect:home',
          'backstage.io/managed-by-origin-location': 'protect:home',
        },
      },
      spec: {
        type: 'camera',
        owner: 'group:default/home',
        provider: 'protect',
        deviceId: `home/${FAKE_PROTECT.camera}`,
        model: 'G5 Bullet',
        capabilities: ['sensor', 'camera'],
        measures: ['motion'],
        dependsOn: [RECORDER],
      },
    });
    expect(get(FAKE_PROTECT.floodlight).spec).toMatchObject({
      type: 'floodlight',
      vendor: 'Ubiquiti',
      capabilities: ['sensor'],
      dependsOn: [
        `device:default/protect-camera-${FAKE_PROTECT.camera}`,
        RECORDER,
      ],
    });
    expect(get(FAKE_PROTECT.recorder).spec).toMatchObject({
      type: 'recorder',
      capabilities: [],
    });
    expect(get(FAKE_PROTECT.doorSensor).spec?.measures).toEqual(['contact']);
    expect(get(FAKE_PROTECT.leakSensor).spec?.measures).toEqual(['leak']);
  });

  it('changes the title of a renamed device, and never its ref', async () => {
    const { get, provider } = await start();
    await provider.sync();
    const before = get(FAKE_PROTECT.camera);
    fake.update(FAKE_PROTECT.camera, { name: 'Pond' });
    await eventually(() =>
      expect(get(FAKE_PROTECT.camera)).toEqual({
        ...before,
        metadata: { ...before.metadata, title: 'Pond' },
      }),
    );
  });

  it('follows devices that are added, removed or moved to a door', async () => {
    const { entities, get, provider } = await start();
    await provider.sync();
    fake.remove(FAKE_PROTECT.floodlight);
    await eventually(() => expect(entities()).toHaveLength(7));
    fake.update(FAKE_PROTECT.sensor, { mountType: 'none' });
    await eventually(() =>
      expect(get(FAKE_PROTECT.sensor).spec?.measures).not.toContain('contact'),
    );
  });

  it('writes nothing for a state, and keeps the entities while offline', async () => {
    const { applyMutation, protect, provider } = await start();
    await provider.sync();
    // The one for the devices of the first connection.
    await new Promise(resolve => setTimeout(resolve, 50));
    applyMutation.mockClear();
    const states: string[] = [];
    protect.subscribe(({ type }) => states.push(type));

    fake.setOpen(FAKE_PROTECT.doorSensor, true);
    fake.setMotion(FAKE_PROTECT.camera, true);
    fake.update(FAKE_PROTECT.sensor, { batteryStatus: { percentage: 3 } });
    fake.update(FAKE_PROTECT.leakSensor, { state: 'DISCONNECTED' });
    await eventually(() => expect(states.length).toBeGreaterThanOrEqual(4));
    fake.setOnline(false);
    await eventually(() =>
      expect(protect.listConsoles()[0].connection).toBe('offline'),
    );
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(applyMutation).not.toHaveBeenCalled();
    // Also on the schedule, they are all still there.
    await provider.sync();
    expect(applyMutation.mock.lastCall![0].entities).toHaveLength(8);
  });

  it('keeps the entities if the console was not reached since the start', async () => {
    fake.setOnline(false);
    const { applyMutation, protect, provider } = await start();
    await eventually(() =>
      expect(protect.listConsoles()[0].connection).toBe('offline'),
    );
    await provider.sync();
    expect(applyMutation).not.toHaveBeenCalled();
    fake.setOnline(true);
    await eventually(() => expect(applyMutation).toHaveBeenCalled());
  });

  it('keeps the entities if the list is incomplete', async () => {
    const { applyMutation, provider } = await start();
    await provider.sync();
    fake.remove(FAKE_PROTECT.recorder);
    await eventually(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('incomplete'),
      ),
    );
    // Those of the start can still come, but none without the recorder.
    for (const [{ entities }] of applyMutation.mock.calls) {
      expect(entities).toHaveLength(8);
    }
  });

  it('leaves out a sensor that measures nothing that is supported', async () => {
    fake.update(FAKE_PROTECT.doorSensor, { mountType: 'none', name: 'Smoke' });
    const { entities, get, provider } = await start();
    await provider.sync();
    await provider.sync();
    expect(entities()).toHaveLength(7);
    expect(get(FAKE_PROTECT.doorSensor)).toBeUndefined();
    const logged = logger.info.mock.calls.filter(([text]) =>
      text.includes("'Smoke'"),
    );
    expect(logged).toHaveLength(1);
  });
});
