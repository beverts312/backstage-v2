import { mockServices } from '@backstage/backend-test-utils';
import {
  Entity,
  entityEnvelopeSchemaValidator,
  resourceEntityV1alpha1Validator,
} from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { isKasaDevice } from '@beverts312/backstage-plugin-kasa-common';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import {
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { KasaEntityProvider } from './KasaEntityProvider';

const nameOf = (type: string, id: string) => `kasa-${type}-${id}`;

describe('KasaEntityProvider', () => {
  let fake: FakeKasa;
  const cleanups: Array<() => void> = [];
  beforeEach(async () => {
    fake = await FakeKasa.start();
  });
  afterEach(async () => {
    cleanups.splice(0).forEach(cleanup => cleanup());
    await fake.close();
  });

  /** Only with the devices that answer, unless told otherwise. */
  async function connect(hosts = fake.config.hosts.slice(0, 4)) {
    const logger = mockServices.logger.mock();
    const kasa = createKasaService({
      config: new ConfigReader({ kasa: { hosts, pollInterval: '2s' } }),
      logger,
    });
    let scheduled!: () => Promise<void>;
    const provider = new KasaEntityProvider({
      kasa,
      logger,
      owner: 'group:default/home',
      taskRunner: {
        run: async ({ fn }) => {
          scheduled = fn as typeof scheduled;
        },
      },
    });
    cleanups.push(
      () => provider.stop(),
      () => kasa.stop(),
    );
    const applyMutation = jest.fn(async (_mutation: any) => {});
    await provider.connect({ applyMutation, refresh: async () => {} });
    // This waits for the one at startup.
    await provider.sync();
    const last = () => applyMutation.mock.lastCall![0];
    const entities = (): Entity[] =>
      (last().entities ?? last().added).map((item: any) => item.entity);
    const nextWrite = () =>
      new Promise<void>(resolve => {
        applyMutation.mockImplementationOnce(async () => resolve());
      });
    return {
      applyMutation,
      entities,
      kasa,
      last,
      nextWrite,
      run: () => scheduled(),
    };
  }

  it('provides a valid entity for each device and outlet', async () => {
    const { entities, last } = await connect();
    expect(last().type).toBe('full');
    expect(last().entities[0].locationKey).toBe('kasa');
    const validate = entityEnvelopeSchemaValidator();
    for (const entity of entities()) {
      expect(() => validate(entity)).not.toThrow();
      expect(await resourceEntityV1alpha1Validator.check(entity)).toBe(true);
      expect(isKasaDevice(entity)).toBe(true);
    }
    expect(
      entities().map(({ metadata, spec }) => [spec!.type, metadata.title]),
    ).toEqual([
      ['kasa-plug', 'Coffee machine'],
      ['kasa-power-strip', 'Desk strip'],
      ['kasa-outlet', 'Monitor'],
      ['kasa-outlet', 'Desk lamp'],
      ['kasa-outlet', 'Freezer'],
      ['kasa-switch', 'Porch light'],
      ['kasa-dimmer', 'Dining room'],
    ]);
    const { plug, strip, outlets } = FAKE_KASA;
    expect(entities()[0]).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: nameOf('plug', plug),
        title: 'Coffee machine',
        description: 'Kasa HS103',
        annotations: {
          'backstage.io/managed-by-location': 'kasa:local',
          'backstage.io/managed-by-origin-location': 'kasa:local',
          'kasa.beverts312.io/device-id': plug,
          'kasa.beverts312.io/model': 'HS103',
          'ubiquiti.beverts312.io/client-mac': '00:00:5e:00:53:31',
        },
      },
      spec: { type: 'kasa-plug', owner: 'group:default/home' },
    });
    expect(entities()[3]).toMatchObject({
      metadata: {
        name: nameOf('outlet', outlets[1]),
        description: 'Outlet 2 of a Kasa KP303',
      },
      spec: { dependsOn: [`resource:default/${nameOf('power-strip', strip)}`] },
    });
  });

  it('has the MAC address as the Clients tab looks for it, once', async () => {
    const { entities } = await connect();
    const macs = entities()
      .map(e => e.metadata.annotations![UBIQUITI_CLIENT_MAC_ANNOTATION])
      .filter(Boolean);
    expect(macs).toHaveLength(4);
    expect(new Set(macs).size).toBe(4);
    expect(macs.map(normalizeMacAddress)).toEqual(macs);
  });

  it('has nothing of what changes, or of the network', async () => {
    const { entities } = await connect();
    expect(JSON.stringify(entities())).not.toMatch(
      /127\.0\.0\.1|123456|Build|rssi|reachable|"on"/,
    );
  });

  it('writes nothing when a device is switched', async () => {
    const { applyMutation, kasa } = await connect();
    applyMutation.mockClear();
    await kasa.setState(FAKE_KASA.plug, { on: true });
    await kasa.setState(FAKE_KASA.dimmer, { brightness: 5 });
    await new Promise(resolve => {
      setTimeout(resolve, 20);
    });
    expect(applyMutation).not.toHaveBeenCalled();
  });

  it('follows a rename of a device or outlet, and keeps the ref', async () => {
    const { entities, nextWrite } = await connect();
    const before = entities();
    const { plug, strip } = fake.devices;
    let written = nextWrite();
    plug.info.alias = 'Kettle';
    await written;
    written = nextWrite();
    strip.info.children[0].alias = 'Big monitor';
    await written;
    const titles = entities().map(({ metadata }) => metadata.title);
    expect(titles).toEqual(expect.arrayContaining(['Kettle', 'Big monitor']));
    expect(entities().map(({ metadata }) => metadata.name)).toEqual(
      before.map(({ metadata }) => metadata.name),
    );
  });

  it('keeps a device that goes offline', async () => {
    const { entities, kasa, last, run } = await connect();
    fake.devices.plug.set({ online: false });
    await kasa.setState(FAKE_KASA.plug, { on: true }).catch(() => {});
    await kasa.setState(FAKE_KASA.plug, { on: true }).catch(() => {});
    expect((await kasa.getState(FAKE_KASA.plug)).reachable).toBe(false);
    await run();
    expect(last().type).toBe('full');
    expect(entities()).toHaveLength(7);
  });

  it('removes nothing until every device has answered', async () => {
    const { entities, last, nextWrite } = await connect(
      fake.config.hosts.slice(0, 5),
    );
    expect(last()).toMatchObject({ type: 'delta', removed: [] });
    expect(entities()).toHaveLength(7);
    const written = nextWrite();
    fake.devices.offline.set({ online: true });
    await written;
    expect(last().type).toBe('full');
    expect(entities()).toHaveLength(8);
  });

  it('removes nothing while a device has taken the place of another', async () => {
    const { entities, last, nextWrite, run } = await connect();
    const { plug, switch: porch } = fake.devices;
    // The plug is gone, and the router gave its address to the switch.
    porch.set({ online: false });
    const written = nextWrite();
    plug.info = porch.info;
    await written;
    await run();
    expect(last()).toMatchObject({ type: 'delta', removed: [] });
    expect(entities()).toHaveLength(6);
  });

  it('tries again after a failed write', async () => {
    const { applyMutation, run } = await connect();
    applyMutation.mockClear();
    applyMutation.mockRejectedValueOnce(new Error('database'));
    await expect(run()).rejects.toThrow('database');
    await run();
    expect(applyMutation).toHaveBeenCalledTimes(2);
  });
});
