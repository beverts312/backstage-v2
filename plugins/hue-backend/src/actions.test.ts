import { createServiceFactory } from '@backstage/backend-plugin-api';
import { actionsRegistryServiceRef } from '@backstage/backend-plugin-api/alpha';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { actionsRegistryServiceMock } from '@backstage/backend-test-utils/alpha';
import { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FAKE_HUE,
  FakeHueBridge,
  RunningFakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';
import { huePlugin } from './plugin';

const entity = (name: string, type: string, id: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name,
    annotations: {
      'hue.beverts312.io/bridge': 'home',
      'hue.beverts312.io/resource-id': id,
    },
  },
  spec: { type, owner: 'home' },
});

const LAMP = 'resource:default/lamp';
const PLUG = 'resource:default/plug';
const GARAGE = 'resource:default/garage';
const OFFICE = 'resource:default/office';

const ADMIN = mockCredentials.user('user:default/admin');
const BOB = mockCredentials.user('user:default/bob');

describe('Hue actions', () => {
  let fake: FakeHueBridge;
  let bridge: RunningFakeHueBridge;
  beforeEach(async () => {
    fake = new FakeHueBridge({ eventIntervalMs: 20 });
    bridge = await fake.listen();
  });
  afterEach(() => bridge.close());

  async function start() {
    const registry = actionsRegistryServiceMock();
    const audit: any[] = [];
    await startTestBackend({
      features: [
        huePlugin,
        createServiceFactory({
          service: actionsRegistryServiceRef,
          deps: {},
          factory: () => registry,
        }),
        catalogServiceMock.factory({
          entities: [
            entity('lamp', 'hue-light', FAKE_HUE.colorLight),
            entity('plug', 'hue-light', FAKE_HUE.plug),
            entity('garage', 'hue-light', FAKE_HUE.unreachableLight),
            entity('office', 'hue-room', FAKE_HUE.room),
            entity('switch', 'hue-accessory', FAKE_HUE.dimmerSwitch),
          ],
        }),
        mockServices.rootConfig.factory({
          data: {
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
          },
        }),
        mockServices.auditor.mock({
          createEvent: async ({ meta }: any) => ({
            success: async () => {
              audit.push({ ok: true, ...meta });
            },
            fail: async () => {
              audit.push({ ok: false, ...meta });
            },
          }),
        }).factory,
        mockServices.permissions.mock({
          // Like the real one, which allows services anything.
          authorize: async (requests: any[], { credentials }: any) =>
            requests.map(({ permission }) => ({
              result:
                permission.name === 'hue.state.read' ||
                credentials.principal.type === 'service' ||
                credentials.principal.userEntityRef === 'user:default/admin'
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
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
    expect(
      actions.map(({ name, attributes }) => [name, attributes.readOnly]),
    ).toEqual([
      ['get-state', true],
      ['set-state', false],
    ]);
  });

  it('gets the state of lights and rooms, for anyone who may see it', async () => {
    const { invoke, audit } = await start();
    const { results } = await invoke(
      'get-state',
      { targets: ['lamp', OFFICE] },
      BOB,
    );
    expect(results).toEqual([
      {
        target: LAMP,
        name: 'Desk lamp',
        state: expect.objectContaining({ on: true, brightness: 60 }),
      },
      {
        target: OFFICE,
        name: 'Office',
        state: expect.objectContaining({ on: true, reachable: true }),
      },
    ]);
    expect(audit).toEqual([]);
  });

  it('sets a light, and records who did it', async () => {
    const { invoke, audit } = await start();
    // The same light twice is one change.
    const { results } = await invoke('set-state', {
      targets: [LAMP, 'lamp'],
      brightness: 30,
      color: '#ff0000',
    });
    expect(results).toEqual([
      {
        target: LAMP,
        name: 'Desk lamp',
        state: expect.objectContaining({ on: true, brightness: 30 }),
      },
    ]);
    expect(fake.commands).toHaveLength(1);
    expect(audit).toEqual([
      {
        ok: true,
        bridge: 'home',
        resourceId: FAKE_HUE.colorLight,
        change: { brightness: 30, color: '#ff0000' },
        user: 'user:default/admin',
      },
    ]);
  });

  it('sets rooms and lights together', async () => {
    const { invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: [OFFICE, PLUG],
      on: false,
    });
    expect(results.map((r: any) => [r.target, r.state.on])).toEqual([
      [OFFICE, false],
      [PLUG, false],
    ]);
    expect(fake.commands.map(({ type }) => type).sort()).toEqual([
      'grouped_light',
      'light',
    ]);
  });

  it('denies users who may not control lights, and records it', async () => {
    const { invoke, audit } = await start();
    await expect(
      invoke('set-state', { targets: [LAMP, PLUG], on: false }, BOB),
    ).rejects.toMatchObject({
      name: 'NotAllowedError',
      message: expect.stringContaining('not allowed to control'),
    });
    expect(fake.commands).toEqual([]);
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({ ok: false, user: 'user:default/bob' });
  });

  it('denies services, which permission checks would allow', async () => {
    const { invoke } = await start();
    await expect(
      invoke(
        'set-state',
        { targets: [LAMP], on: false },
        mockCredentials.service(),
      ),
    ).rejects.toThrow(/Only users/);
    expect(fake.commands).toEqual([]);
  });

  it('says which targets failed, and which worked', async () => {
    const { invoke } = await start();
    const change = invoke('set-state', {
      targets: [LAMP, PLUG, GARAGE],
      brightness: 10,
    });
    await expect(change).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringMatching(
        /plug: .*does not support brightness; .*garage: .*communication issues.*; These did work: resource:default\/lamp$/,
      ),
    });
  });

  it.each([
    [{ targets: [LAMP, 'nope'], on: false }, 'NotFoundError', /default\/nope/],
    [{ targets: [LAMP, 'switch'], on: false }, 'InputError', /Not a Hue light/],
    [{ targets: ['a:'], on: false }, 'InputError', /not an entity ref/],
    [{ targets: [], on: false }, 'InputError', /Invalid input/],
    [{ targets: [LAMP] }, 'InputError', /Nothing to change/],
    [{ targets: [LAMP], brightness: 0 }, 'InputError', /Invalid input/],
    [
      { targets: [LAMP], color: '#ff0000', temperature: 2700 },
      'InputError',
      /not both/,
    ],
  ])('changes nothing for %j', async (input, name, message) => {
    const { invoke } = await start();
    const error = await invoke('set-state', input).catch(e => e);
    expect(error.name).toBe(name);
    expect(error.message).toMatch(message);
    expect(fake.commands).toEqual([]);
  });

  it('says that a bridge is offline', async () => {
    await bridge.close();
    const { invoke } = await start();
    await expect(invoke('get-state', { targets: [LAMP] })).rejects.toThrow(
      "Hue bridge 'home' is offline",
    );
  });
});
