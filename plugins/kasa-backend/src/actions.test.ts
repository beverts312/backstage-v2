import { mockCredentials, mockServices } from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { createKasaService } from '@beverts312/backstage-plugin-kasa-node';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { registerKasaActions } from './actions';
import { KasaController } from './KasaController';

const { plug, dimmer, strip, switch: wallSwitch } = FAKE_KASA;
const ADMIN = mockCredentials.user('user:default/admin');
const BOB = mockCredentials.user('user:default/bob');

const entity = (ref: string, annotations = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: parseEntityRef(ref).name, annotations },
});

describe('Kasa actions', () => {
  let fake: FakeKasa;
  let stop: () => void;
  beforeEach(async () => {
    fake = await FakeKasa.start();
  });
  afterEach(async () => {
    stop();
    await fake.close();
  });

  const commands = () =>
    Object.values(fake.devices).flatMap(device => device.commands);

  async function start() {
    const logger = mockServices.logger.mock();
    const kasa = createKasaService({ config: new ConfigReader({}), logger });
    stop = kasa.stop;
    kasa.setDevices(fake.sources);
    while (kasa.listDevices().filter(d => d.reachable).length < 4) {
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
    }
    const audit: any[] = [];
    const controller = new KasaController({
      auditor: mockServices.auditor.mock({
        createEvent: async ({ meta }: any) => ({
          success: async () => {
            audit.push({ ok: true, ...meta });
          },
          fail: async () => {
            audit.push({ ok: false, ...meta });
          },
        }),
      }),
      auth: mockServices.auth(),
      kasa,
      logger,
      permissions: mockServices.permissions.mock({
        // Like the real one, which allows services anything.
        authorize: async (requests: any[], { credentials }: any) =>
          requests.map(({ permission }) => ({
            result:
              permission.name === 'kasa.state.read' ||
              credentials.principal.type === 'service' ||
              credentials.principal.userEntityRef === 'user:default/admin'
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
          })) as any,
      }),
    });
    const registry = actionsRegistryServiceMock();
    registerKasaActions({
      actionsRegistry: registry,
      catalog: catalogServiceMock({
        entities: [
          ...fake.sources.map(({ entityRef }) =>
            entity(entityRef, { 'kasa.beverts312.io/device': 'true' }),
          ),
          entity('resource:default/new', {
            'kasa.beverts312.io/device': 'true',
          }),
          entity('resource:default/sofa'),
        ],
      }),
      controller,
    });
    const invoke = async (name: string, input: any, credentials: any = ADMIN) =>
      (await registry.invoke({ id: `test:${name}`, input, credentials }))
        .output as any;
    return { registry, invoke, audit };
  }

  it('only runs get-state in a dry run', async () => {
    const { registry } = await start();
    const { actions } = await registry.list();
    // The scaffolder dry-runs what is read-only and not destructive.
    expect(actions.map(({ name, attributes }) => [name, attributes])).toEqual([
      ['get-state', { readOnly: true, destructive: false, idempotent: true }],
      ['set-state', { readOnly: false, destructive: true, idempotent: true }],
    ]);
  });

  it('gets the state of devices, for anyone who may see it', async () => {
    const { invoke, audit } = await start();
    const { results } = await invoke(
      'get-state',
      { targets: [parseEntityRef(strip).name, FAKE_KASA.offline] },
      BOB,
    );
    expect(results).toEqual([
      {
        target: strip,
        name: 'Desk strip',
        protected: true,
        state: {
          on: false,
          outlets: [
            { outlet: 1, name: 'Monitor', on: false, protected: false },
            { outlet: 2, name: 'Desk lamp', on: false, protected: false },
            { outlet: 3, name: 'Freezer', on: false, protected: true },
          ],
          reachable: true,
          lastSeenAt: expect.any(String),
        },
      },
      {
        target: FAKE_KASA.offline,
        name: 'Garage fan',
        protected: false,
        state: { reachable: false },
      },
    ]);
    expect(audit).toEqual([]);
  });

  it('switches a device, and records who did it', async () => {
    const { invoke, audit } = await start();
    // The same device twice is one change.
    const { results } = await invoke('set-state', {
      targets: [plug, parseEntityRef(plug).name],
      on: true,
    });
    expect(results).toEqual([
      expect.objectContaining({
        target: plug,
        state: expect.objectContaining({ on: true }),
      }),
    ]);
    expect(audit).toEqual([
      {
        ok: true,
        entityRef: plug,
        change: { on: true },
        user: 'user:default/admin',
      },
    ]);
  });

  it('switches several devices, dims one, and switches an outlet', async () => {
    const { invoke } = await start();
    const states = async (input: object) =>
      (await invoke('set-state', input)).results.map(({ state }: any) => state);
    expect(await states({ targets: [plug, dimmer], on: true })).toEqual([
      expect.objectContaining({ on: true }),
      expect.objectContaining({ on: true, brightness: 60 }),
    ]);
    expect(await states({ targets: [dimmer], brightness: 20 })).toEqual([
      expect.objectContaining({ on: true, brightness: 20 }),
    ]);
    const [{ outlets }] = await states({
      targets: [strip],
      on: true,
      outlet: 2,
    });
    expect(outlets.map(({ on }: any) => on)).toEqual([false, true, false]);
  });

  it('denies users who may not control devices, and records it', async () => {
    const { invoke, audit } = await start();
    await expect(
      invoke('set-state', { targets: [plug, dimmer], on: true }, BOB),
    ).rejects.toMatchObject({
      name: 'NotAllowedError',
      message: expect.stringContaining('not allowed to control'),
    });
    expect(commands()).toEqual([]);
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({ ok: false, user: 'user:default/bob' });
  });

  it('denies services, which permission checks would allow', async () => {
    const { invoke } = await start();
    await expect(
      invoke(
        'set-state',
        { targets: [plug], on: true },
        mockCredentials.service(),
      ),
    ).rejects.toThrow(/Only users/);
    expect(commands()).toEqual([]);
  });

  it('refuses what is protected, also for admins', async () => {
    const { invoke, audit } = await start();
    for (const input of [{ on: false }, { on: true, outlet: 3 }]) {
      await expect(
        invoke('set-state', { targets: [strip], ...input }),
      ).rejects.toMatchObject({
        name: 'NotAllowedError',
        message: expect.stringMatching(/protected/),
      });
    }
    expect(commands()).toEqual([]);
    expect(audit.map(({ ok }) => ok)).toEqual([false, false]);
  });

  it('says which targets failed, and which worked', async () => {
    const { invoke } = await start();
    const change = invoke('set-state', {
      targets: [plug, strip, FAKE_KASA.offline, 'new'],
      on: true,
    });
    const error = await change.catch(e => e);
    expect(error.name).toBe('ServiceUnavailableError');
    expect(error.message).toContain(`${strip}: `);
    expect(error.message).toMatch(/protected/);
    // Not where it is in the network.
    expect(error.message).toContain(
      `${FAKE_KASA.offline}: The Kasa device can't be reached`,
    );
    expect(error.message).toContain('resource:default/new: ');
    expect(error.message).toMatch(new RegExp(`These did work: ${plug}$`));
  });

  it.each([
    [{ targets: [plug, 'nope'], on: true }, 'NotFoundError', /default\/nope/],
    [{ targets: [plug, 'sofa'], on: true }, 'InputError', /Not a Kasa device/],
    [{ targets: ['a:'], on: true }, 'InputError', /not an entity ref/],
    [{ targets: [], on: true }, 'InputError', /Invalid input/],
    [{ targets: [plug] }, 'InputError', /Nothing to change/],
    [{ targets: [dimmer], brightness: 0 }, 'InputError', /Invalid input/],
    [{ targets: [dimmer], brightness: 5, on: false }, 'InputError', /not both/],
    [
      { targets: [strip, wallSwitch], on: true, outlet: 1 },
      'InputError',
      /single target/,
    ],
  ])('changes nothing for %j', async (input, name, message) => {
    const { invoke } = await start();
    const error = await invoke('set-state', input).catch(e => e);
    expect(error.name).toBe(name);
    expect(error.message).toMatch(message);
    expect(commands()).toEqual([]);
  });
});
