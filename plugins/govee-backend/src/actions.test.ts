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
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import { goveePlugin } from './plugin';

const entity = (name: string, id: string, type = 'govee-light'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, annotations: { 'govee.beverts312.io/device-id': id } },
  spec: { type, owner: 'home' },
});

const TV = 'resource:default/tv';
const HALLWAY = 'resource:default/hallway';
const GARDEN = 'resource:default/garden';

const ADMIN = mockCredentials.user('user:default/admin');
const BOB = mockCredentials.user('user:default/bob');

describe('Govee actions', () => {
  let fake: FakeGovee;
  let cloud: RunningFakeGovee;
  beforeEach(async () => {
    fake = new FakeGovee({ rateLimit: false });
    cloud = await fake.listen();
  });
  afterEach(() => cloud.close());

  async function start() {
    const registry = actionsRegistryServiceMock();
    const audit: any[] = [];
    await startTestBackend({
      features: [
        goveePlugin,
        createServiceFactory({
          service: actionsRegistryServiceRef,
          deps: {},
          factory: () => registry,
        }),
        catalogServiceMock.factory({
          entities: [
            entity('tv', FAKE_GOVEE.colorLight),
            entity('hallway', FAKE_GOVEE.whiteLight),
            entity('garden', FAKE_GOVEE.offlineLight),
            entity('sensor', FAKE_GOVEE.thermometer, 'sensor'),
          ],
        }),
        mockServices.rootConfig.factory({
          data: { govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url } },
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
                permission.name === 'govee.state.read' ||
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

  it('gets the state of lights, for anyone who may see it', async () => {
    const { invoke, audit } = await start();
    const { results } = await invoke(
      'get-state',
      { targets: ['tv', GARDEN] },
      BOB,
    );
    expect(results).toEqual([
      {
        target: TV,
        name: 'TV backlight',
        state: { on: true, brightness: 50, color: '#ff0000', reachable: true },
      },
      {
        target: GARDEN,
        name: 'Garden lights',
        state: expect.objectContaining({ reachable: false }),
      },
    ]);
    expect(audit).toEqual([]);
  });

  it('sets a light, and records who did it', async () => {
    const { invoke, audit } = await start();
    // The same light twice is one change.
    const { results } = await invoke('set-state', {
      targets: [TV, 'tv'],
      brightness: 30,
      color: '#0000ff',
    });
    expect(results).toEqual([
      {
        target: TV,
        name: 'TV backlight',
        state: { on: true, brightness: 30, color: '#0000ff', reachable: true },
      },
    ]);
    expect(audit).toEqual([
      {
        ok: true,
        deviceId: FAKE_GOVEE.colorLight,
        change: { brightness: 30, color: '#0000ff' },
        user: 'user:default/admin',
      },
    ]);
  });

  it('sets several lights', async () => {
    const { invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: [TV, HALLWAY],
      brightness: 70,
    });
    expect(
      results.map((r: any) => [r.target, r.state.on, r.state.brightness]),
    ).toEqual([
      [TV, true, 70],
      [HALLWAY, true, 70],
    ]);
  });

  it('denies users who may not control lights, and records it', async () => {
    const { invoke, audit } = await start();
    await expect(
      invoke('set-state', { targets: [TV, HALLWAY], on: false }, BOB),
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
        { targets: [TV], on: false },
        mockCredentials.service(),
      ),
    ).rejects.toThrow(/Only users/);
    expect(fake.commands).toEqual([]);
  });

  it('says which targets failed, and which worked', async () => {
    const { invoke } = await start();
    const change = invoke('set-state', {
      targets: [TV, HALLWAY, GARDEN],
      color: '#00ff00',
    });
    await expect(change).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringMatching(
        /hallway: .*does not support color; .*garden: .*offline.*; These did work: resource:default\/tv$/,
      ),
    });
  });

  it.each([
    [{ targets: [TV, 'nope'], on: false }, 'NotFoundError', /default\/nope/],
    [{ targets: [TV, 'sensor'], on: false }, 'InputError', /Not a Govee light/],
    [{ targets: ['a:'], on: false }, 'InputError', /not an entity ref/],
    [{ targets: [], on: false }, 'InputError', /Invalid input/],
    [{ targets: [TV] }, 'InputError', /Nothing to change/],
    [{ targets: [TV], brightness: 0 }, 'InputError', /Invalid input/],
    [
      { targets: [TV], color: '#ff0000', temperature: 2700 },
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

  it('says when to try again after too many requests', async () => {
    const { invoke } = await start();
    fake.refuseRequests(1, { retryAfterSeconds: 120 });
    await expect(invoke('get-state', { targets: [TV] })).rejects.toThrow(
      /Try again in 120 seconds/,
    );
  });

  it('says that Govee is unavailable, without saying why', async () => {
    await cloud.close();
    const { invoke } = await start();
    await expect(invoke('get-state', { targets: [TV] })).rejects.toThrow(
      `${TV}: Govee is not available`,
    );
  });
});
