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
  FAKE_NEST,
  FakeNest,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import { nestPlugin } from './plugin';

const entity = (
  name: string,
  id: string,
  type = 'nest-thermostat',
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, annotations: { 'nest.beverts312.io/device-id': id } },
  spec: { type, owner: 'home' },
});

const UPSTAIRS = 'resource:default/upstairs';
const LIVING = 'resource:default/living';
const GARAGE = 'resource:default/garage';

const ADMIN = mockCredentials.user('user:default/admin');
const BOB = mockCredentials.user('user:default/bob');

describe('Nest actions', () => {
  let fake: FakeNest;
  let google: RunningFakeNest;
  beforeEach(async () => {
    fake = new FakeNest({ rateLimit: false });
    google = await fake.listen();
  });
  afterEach(() => google.close());

  async function start() {
    const { projectId, clientId, clientSecret, refreshToken } = FAKE_NEST;
    const registry = actionsRegistryServiceMock();
    const audit: any[] = [];
    await startTestBackend({
      features: [
        nestPlugin,
        createServiceFactory({
          service: actionsRegistryServiceRef,
          deps: {},
          factory: () => registry,
        }),
        catalogServiceMock.factory({
          entities: [
            entity('upstairs', FAKE_NEST.heatOnly),
            entity('living', FAKE_NEST.heatCool),
            entity('garage', FAKE_NEST.offline),
            entity('camera', FAKE_NEST.camera, 'camera'),
          ],
        }),
        mockServices.rootConfig.factory({
          data: {
            nest: {
              projectId,
              clientId,
              clientSecret,
              refreshToken,
              apiUrl: google.url,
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
                permission.name === 'nest.state.read' ||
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
      actions.map(({ name, attributes: { readOnly, destructive } }) => [
        name,
        readOnly && !destructive,
      ]),
    ).toEqual([
      ['get-state', true],
      ['set-state', false],
    ]);
  });

  it('gets the state, for anyone who may see it', async () => {
    const { invoke, audit } = await start();
    const { results } = await invoke(
      'get-state',
      { targets: ['upstairs', GARAGE] },
      BOB,
    );
    expect(results).toEqual([
      {
        target: UPSTAIRS,
        name: 'Upstairs',
        displayUnit: 'celsius',
        modes: ['heat', 'off'],
        state: expect.objectContaining({
          reachable: true,
          temperatureCelsius: 20.5,
          mode: 'heat',
          heatCelsius: 20,
        }),
      },
      {
        target: GARAGE,
        name: 'Garage',
        displayUnit: 'fahrenheit',
        modes: expect.arrayContaining(['cool']),
        state: expect.objectContaining({ reachable: false }),
      },
    ]);
    expect(audit).toEqual([]);
    expect(fake.commands).toEqual([]);
  });

  it('sets one, and records who did it', async () => {
    const { invoke, audit } = await start();
    // The same one twice is one change.
    const { results } = await invoke('set-state', {
      targets: [UPSTAIRS, 'upstairs'],
      temperature: 21.5,
      unit: 'celsius',
    });
    expect(results).toMatchObject([
      { target: UPSTAIRS, state: { mode: 'heat', heatCelsius: 21.5 } },
    ]);
    expect(fake.commands).toHaveLength(1);
    expect(audit).toEqual([
      {
        ok: true,
        deviceId: FAKE_NEST.heatOnly,
        change: { temperatureCelsius: 21.5 },
        user: 'user:default/admin',
      },
    ]);
  });

  it('uses the unit, and the mode that is set with the temperature', async () => {
    const { invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: [LIVING],
      mode: 'cool',
      temperature: 77,
      unit: 'fahrenheit',
    });
    expect(results[0].state).toMatchObject({ mode: 'cool', coolCelsius: 25 });
    expect(results[0].state.heatCelsius).toBeUndefined();
  });

  it('sets a range', async () => {
    const { invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: [LIVING],
      heat: 68,
      cool: 77,
      unit: 'fahrenheit',
    });
    expect(results[0].state).toMatchObject({
      heatCelsius: 20,
      coolCelsius: 25,
    });
  });

  it('sets several', async () => {
    const { invoke } = await start();
    const { results } = await invoke('set-state', {
      targets: [UPSTAIRS, LIVING],
      eco: true,
    });
    expect(results.map((r: any) => [r.target, r.state.eco])).toEqual([
      [UPSTAIRS, true],
      [LIVING, true],
    ]);
  });

  it('denies users who may not control thermostats, and records it', async () => {
    const { invoke, audit } = await start();
    // Also where the temperature would not work: that is not checked first.
    const input = { targets: [UPSTAIRS, LIVING], temperature: 21 };
    await expect(
      invoke('set-state', { ...input, unit: 'celsius' }, BOB),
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
        { targets: [UPSTAIRS], eco: true },
        mockCredentials.service(),
      ),
    ).rejects.toThrow(/Only users/);
    expect(fake.commands).toEqual([]);
  });

  it('says which failed, and which worked', async () => {
    const { invoke } = await start();
    const change = invoke('set-state', {
      targets: [UPSTAIRS, LIVING, GARAGE],
      mode: 'heat',
      temperature: 21,
      unit: 'celsius',
    });
    await expect(change).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
      message: expect.stringMatching(
        /^resource:default\/garage: .*offline.*; These did work: resource:default\/upstairs, resource:default\/living$/,
      ),
    });
  });

  it.each([
    [{ temperature: 35, unit: 'celsius' }, UPSTAIRS, /from 10 to 30 °C/],
    [{ temperature: 20, unit: 'fahrenheit' }, UPSTAIRS, /from 10 to 30 °C/],
    [{ temperature: 20 }, UPSTAIRS, /Set unit to celsius or fahrenheit/],
    [{ heat: 20 }, LIVING, /Set unit to celsius or fahrenheit/],
    [{ temperature: 20, unit: 'kelvin' }, UPSTAIRS, /Invalid input/],
    [{ temperature: 20, heat: 19, unit: 'celsius' }, LIVING, /not both/],
    [{ heat: 22, cool: 22, unit: 'celsius' }, LIVING, /higher than heat/],
    [{ temperature: 20, unit: 'celsius' }, LIVING, /Set heat and cool instead/],
    [{ temperature: 20, unit: 'celsius' }, GARAGE, /is off. Set a mode too/],
    [{ eco: true, temperature: 20, unit: 'celsius' }, UPSTAIRS, /is in eco/],
    [{ mode: 'cool' }, UPSTAIRS, /does not support the mode cool/],
    [{ mode: 'warm' }, UPSTAIRS, /Invalid input/],
    [{}, UPSTAIRS, /Nothing to change/],
    [{ unit: 'celsius' }, UPSTAIRS, /Nothing to change/],
    [{ eco: true }, 'camera', /Not a Nest thermostat/],
    [{ eco: true }, 'a:', /not an entity ref/],
  ])('changes nothing for %j on %s', async (input, target, message) => {
    const { invoke } = await start();
    const error = await invoke('set-state', {
      targets: [target],
      ...input,
    }).catch(e => e);
    expect(error.name).toBe('InputError');
    expect(error.message).toMatch(message);
    expect(fake.commands).toEqual([]);
  });

  it('changes nothing if one target does not exist', async () => {
    const { invoke } = await start();
    await expect(
      invoke('set-state', { targets: [UPSTAIRS, 'nope'], eco: true }),
    ).rejects.toMatchObject({
      name: 'NotFoundError',
      message: 'Not in the catalog: resource:default/nope',
    });
    expect(fake.commands).toEqual([]);
  });

  it('says when to try again after too many requests', async () => {
    const { invoke } = await start();
    fake.refuseRequests(1, { retryAfterSeconds: 120 });
    await expect(invoke('get-state', { targets: [UPSTAIRS] })).rejects.toThrow(
      /Try again in 120 seconds/,
    );
  });

  it('says that Nest is unavailable, without saying why', async () => {
    await google.close();
    const { invoke } = await start();
    await expect(invoke('get-state', { targets: [UPSTAIRS] })).rejects.toThrow(
      `${UPSTAIRS}: Nest is not available`,
    );
  });
});
