import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import { Entity } from '@backstage/catalog-model';
import { createHueService } from '@beverts312/backstage-plugin-hue-node';
import {
  FAKE_HUE,
  FakeHueBridge,
  RunningFakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';
import { createHueEntityProvider } from './createHueEntityProvider';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function eventually(check: () => void) {
  const deadline = performance.now() + 5000;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (performance.now() > deadline) {
        throw error;
      }
    }
    await sleep(10);
  }
}

// What all vendors have in common is tested in smart-home-node.
describe('createHueEntityProvider', () => {
  let fake: FakeHueBridge;
  let bridge: RunningFakeHueBridge;
  const cleanups: Array<() => void> = [];
  beforeEach(async () => {
    fake = new FakeHueBridge({ eventIntervalMs: 20 });
    bridge = await fake.listen();
  });
  afterEach(async () => {
    cleanups.splice(0).forEach(cleanup => cleanup());
    await bridge.close();
  });

  async function start() {
    const hue = createHueService({
      config: new ConfigReader({
        hue: {
          bridges: [
            {
              name: 'home',
              host: bridge.url,
              bridgeId: FAKE_HUE.bridgeId,
              applicationKey: FAKE_HUE.applicationKey,
            },
          ],
        },
      }),
      logger: mockServices.logger.mock(),
    });
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const provider = createHueEntityProvider({
      bridge: 'home',
      hue,
      logger,
      owner: 'group:default/home',
      taskRunner: { run: async () => {} },
      settleMs: 50,
    });
    const applyMutation = jest.fn(async (_mutation: any) => {});
    cleanups.push(
      () => provider.stop(),
      () => hue.stop(),
    );
    await provider.connect({ applyMutation, refresh: async () => {} });
    const entities = (): Entity[] =>
      (applyMutation.mock.lastCall?.[0].entities ?? []).map(
        (item: any) => item.entity,
      );
    const find = (resourceId: string) =>
      entities().find(e => e.spec?.deviceId === `home/${resourceId}`);
    return { hue, provider, applyMutation, entities, find };
  }

  /** Started, and with nothing left to do. */
  async function synced() {
    const context = await start();
    await eventually(() => expect(context.entities()).toHaveLength(8));
    await sleep(150);
    context.applyMutation.mockClear();
    return context;
  }

  it('provides a device for everything on the bridge', async () => {
    const { applyMutation, entities, find } = await start();
    await eventually(() => expect(entities()).toHaveLength(8));

    const [mutation] = applyMutation.mock.lastCall!;
    expect(mutation.type).toBe('full');
    // By this name, the entities of before are replaced.
    expect(mutation.entities[0].locationKey).toBe('hue:home');
    const names = entities().map(e => e.metadata.name);
    expect(new Set(names).size).toBe(8);

    expect(find(FAKE_HUE.colorLight)).toEqual({
      apiVersion: 'smart-home.beverts312.io/v1alpha1',
      kind: 'Device',
      metadata: {
        name: 'hue-light-000000000002',
        title: 'Desk lamp',
        description: 'Hue color lamp (LCA001)',
        annotations: {
          'backstage.io/managed-by-location': 'hue:home',
          'backstage.io/managed-by-origin-location': 'hue:home',
        },
      },
      spec: {
        type: 'light',
        owner: 'group:default/home',
        provider: 'hue',
        deviceId: `home/${FAKE_HUE.colorLight}`,
        vendor: 'Philips Hue',
        model: 'LCA001',
        capabilities: ['light'],
        dependsOn: ['device:default/hue-bridge-home'],
      },
    });
    expect(find(FAKE_HUE.bridge)).toMatchObject({
      metadata: { name: 'hue-bridge-home' },
      spec: { type: 'bridge', capabilities: [] },
    });
    expect(find(FAKE_HUE.bridge)?.spec).not.toHaveProperty('dependsOn');
    expect(find(FAKE_HUE.dimmerSwitch)).toMatchObject({
      metadata: { name: 'hue-accessory-000000000006' },
      spec: { type: 'accessory', capabilities: [] },
    });
    // To a bridge it is a light, and it was one before.
    expect(find(FAKE_HUE.plug)).toMatchObject({
      metadata: { name: 'hue-light-000000000004' },
      spec: { type: 'plug', capabilities: ['switch'] },
    });
    expect(find(FAKE_HUE.room)).toMatchObject({
      metadata: { name: 'hue-room-000000000001', title: 'Office' },
      spec: {
        type: 'light-group',
        capabilities: ['light'],
        dependsOn: [
          'device:default/hue-light-000000000002',
          'device:default/hue-light-000000000003',
        ],
      },
    });
    expect(find(FAKE_HUE.zone)?.metadata.name).toBe('hue-zone-000000000001');
  });

  it('keeps the ref of a light that is renamed', async () => {
    const { applyMutation, find } = await synced();
    fake.rename(FAKE_HUE.colorLight, 'Reading lamp');
    await eventually(() =>
      expect(find(FAKE_HUE.colorLight)?.metadata).toMatchObject({
        name: 'hue-light-000000000002',
        title: 'Reading lamp',
      }),
    );
    expect(applyMutation).toHaveBeenCalledTimes(1);
  });

  it('follows devices that are added and removed', async () => {
    const { entities, find } = await synced();
    const plug = fake.addPlug('Fan');
    await eventually(() =>
      expect(find(plug)).toMatchObject({
        metadata: { title: 'Fan' },
        spec: { type: 'plug' },
      }),
    );
    fake.removeDevice(FAKE_HUE.colorLight);
    await eventually(() => {
      expect(entities()).toHaveLength(8);
      expect(find(FAKE_HUE.colorLight)).toBeUndefined();
    });
    expect(find(FAKE_HUE.room)?.spec?.dependsOn).toEqual([
      'device:default/hue-light-000000000003',
    ]);
  });

  it('writes nothing when lights are used or lose power', async () => {
    const { applyMutation, hue } = await synced();
    const onEvent = jest.fn();
    hue.subscribe(onEvent);
    fake.changeLight(FAKE_HUE.colorLight, {
      on: { on: false },
      dimming: { brightness: 5 },
    });
    fake.setReachable(FAKE_HUE.whiteLight, false);
    await eventually(() => expect(onEvent).toHaveBeenCalled());
    await sleep(200);
    expect(applyMutation).not.toHaveBeenCalled();
  });

  it('keeps the entities while the bridge is offline', async () => {
    const { applyMutation, provider, hue } = await synced();
    await bridge.close();
    await eventually(() =>
      expect(hue.listBridges()[0].connection).not.toBe('connected'),
    );
    await provider.sync();
    expect(applyMutation).not.toHaveBeenCalled();
  }, 15_000);

  it('keeps the entities if the list is not complete', async () => {
    const { applyMutation, provider, hue } = await synced();
    const complete = await hue.listResources('home');
    const list = jest.spyOn(hue, 'listResources');
    for (const incomplete of [
      [],
      complete.filter(({ type }) => type !== 'bridge'),
    ]) {
      list.mockResolvedValueOnce(incomplete);
      await provider.sync();
    }
    expect(applyMutation).not.toHaveBeenCalled();
  });

  it('tries again after a failed write', async () => {
    const { applyMutation, provider } = await synced();
    applyMutation.mockRejectedValueOnce(new Error('database'));
    await expect(provider.sync()).rejects.toThrow('database');
    await provider.sync();
    expect(applyMutation).toHaveBeenCalledTimes(2);
  });
});
