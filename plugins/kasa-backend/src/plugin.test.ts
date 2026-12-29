import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { parseEntityRef } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  DefaultApiClient,
  kasaPermissions,
} from '@beverts312/backstage-plugin-kasa-common';
import {
  FAKE_KASA,
  FakeKasa,
} from '@beverts312/backstage-plugin-kasa-node/testUtils';
import { ubiquitiServiceRef } from '@beverts312/backstage-plugin-ubiquiti-node';
import request from 'supertest';
import { kasaPlugin } from './plugin';

const LIST = '/api/kasa/devices';
const urlOf = (entityRef: string) => {
  const { kind, namespace, name } = parseEntityRef(entityRef);
  return `${LIST}/${kind}/${namespace}/${name}`;
};
const PLUG = urlOf(FAKE_KASA.plug);
const STRIP = urlOf(FAKE_KASA.strip);
const DIMMER = urlOf(FAKE_KASA.dimmer);

describe('kasaPlugin', () => {
  let fake: FakeKasa;
  let stop: (() => Promise<void>) | undefined;

  beforeEach(async () => {
    fake = await FakeKasa.start();
  });
  afterEach(async () => {
    await stop?.();
    await fake.close();
  });

  const waitUntil = async (check: () => unknown) => {
    while (!(await check())) {
      await new Promise(resolve => {
        setTimeout(resolve, 20);
      });
    }
  };

  /** Finds the devices in the catalog and UniFi, as in production. */
  async function start(allow: (permission: string) => boolean = () => true) {
    const audit: any[] = [];
    const publish = jest.fn(async (_: any) => {});
    const registry = mockServices.permissionsRegistry.mock();
    const scheduler = mockServices.scheduler.mock();
    const { sources } = fake;
    const backend = await startTestBackend({
      features: [
        kasaPlugin,
        registry.factory,
        scheduler.factory,
        mockServices.rootConfig.factory({
          data: { kasa: { pollInterval: { seconds: 2 } } },
        }),
        catalogServiceMock.factory({
          entities: sources.map(source => ({
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Resource',
            metadata: {
              name: parseEntityRef(source.entityRef).name,
              title: source.name,
              annotations: {
                'kasa.beverts312.io/device': 'true',
                'ubiquiti.beverts312.io/client-mac': source.macAddress,
                ...(source.protected && {
                  'kasa.beverts312.io/protected': String(source.protected),
                }),
              },
            },
          })),
        }),
        createServiceFactory({
          service: ubiquitiServiceRef,
          deps: {},
          factory: () => ({
            listConsoles: () => [{ name: 'home' }],
            listSites: async () => [{ console: 'home', site: 'x', name: 'x' }],
            listDevices: async () => [],
            listClients: async () =>
              sources.map(({ entityRef, host, macAddress, name }) => ({
                console: 'home',
                site: 'x',
                id: entityRef,
                name,
                type: 'wireless' as const,
                macAddress,
                ipAddress: host,
              })),
          }),
        }),
        mockServices.auditor.mock({
          createEvent: async ({ eventId, meta }: any) => ({
            success: async () => {
              audit.push({ eventId, ok: true, ...meta });
            },
            fail: async ({ error }: any) => {
              audit.push({ eventId, ok: false, error: error.name, ...meta });
            },
          }),
        }).factory,
        mockServices.permissions.mock({
          authorize: async (requests: AuthorizePermissionRequest[]) =>
            requests.map(({ permission }) => ({
              result: allow(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
            })) as any,
        }).factory,
        createServiceFactory({
          service: signalsServiceRef,
          deps: {},
          factory: () => ({ publish }),
        }),
      ],
    });
    stop = () => backend.stop();
    const app = request(backend.server);
    const [{ fn }] = scheduler.scheduleTask.mock.calls[0] as any;
    await fn();
    const { plug, strip, dimmer, switch: wallSwitch } = FAKE_KASA;
    const seen = () =>
      publish.mock.calls.flatMap(([{ message }]) => message.entityRefs);
    // Each is told about when it is added, and when it answers.
    await waitUntil(() =>
      [plug, strip, dimmer, wallSwitch].every(
        ref => seen().filter(other => other === ref).length >= 2,
      ),
    );
    publish.mockClear();
    return { app, audit, port: backend.server.port(), publish, registry };
  }

  it('is healthy, and has its permissions', async () => {
    const { app, registry } = await start();
    const { body } = await app
      .get('/api/kasa/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect(registry.addPermissions).toHaveBeenCalledWith(kasaPermissions);
  });

  it('gives devices with their state', async () => {
    const { app } = await start();
    const { body } = await app.get(LIST).expect(200);
    expect(
      body.items.map((d: any) => [d.name, d.reachable, d.on, d.protected]),
    ).toEqual([
      ['Dining room', true, false, false],
      ['Hallway lamp', false, undefined, false],
      ['Garage fan', false, undefined, false],
      ['Coffee machine', true, false, false],
      ['Desk strip', true, false, true],
      ['Porch light', true, true, false],
    ]);
    // Neither where they are in the network nor in the world.
    expect(JSON.stringify(body)).not.toMatch(/127\.0\.0|latitude|00:00:5e/i);
    expect((await app.get(DIMMER).expect(200)).body).toEqual({
      entityRef: FAKE_KASA.dimmer,
      name: 'Dining room',
      type: 'dimmer',
      model: 'HS220',
      firmware: expect.any(String),
      hardware: expect.any(String),
      signalDbm: -78,
      on: false,
      brightness: 60,
      protected: false,
      reachable: true,
      lastSeenAt: expect.any(String),
    });
    await app.get(DIMMER.replace('resource', 'Resource')).expect(200);
    await app.get(`${LIST}/resource/default/x`).expect(404);
  });

  it('changes devices for the generated client, and says who did', async () => {
    const { audit, port, publish } = await start();
    const client = new DefaultApiClient({
      discoveryApi: {
        getBaseUrl: async id => `http://localhost:${port}/api/${id}`,
      },
    });
    const change = async (entityRef: string, body: object) => {
      const response = await client.changeState({
        path: parseEntityRef(entityRef),
        body,
      });
      return response.json();
    };
    expect(await change(FAKE_KASA.dimmer, { brightness: 20 })).toMatchObject({
      on: true,
      brightness: 20,
    });
    const strip = await change(FAKE_KASA.strip, { on: true, outlet: 2 });
    expect(strip.outlets?.map(({ on }) => on)).toEqual([false, true, false]);
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        user: 'user:default/mock',
        entityRef: FAKE_KASA.dimmer,
        change: { brightness: 20 },
      },
      expect.objectContaining({ entityRef: FAKE_KASA.strip, ok: true }),
    ]);
    expect(publish).toHaveBeenCalledWith({
      recipients: { type: 'broadcast' },
      channel: 'kasa',
      message: { entityRefs: [FAKE_KASA.strip] },
    });
  });

  it('sends one signal for a change made elsewhere', async () => {
    const { app, publish } = await start();
    fake.devices.plug.set({ on: true });
    await waitUntil(() => publish.mock.calls.length);
    expect((await app.get(PLUG)).body.on).toBe(true);
    // The next polls find nothing new.
    await new Promise(resolve => {
      setTimeout(resolve, 2_500);
    });
    expect(publish.mock.calls.map(([{ message }]) => message)).toEqual([
      { entityRefs: [FAKE_KASA.plug] },
    ]);
  });

  it('refuses what is not possible, and says why', async () => {
    const { app, audit } = await start();
    fake.devices.switch.set({ online: false });
    fake.devices.dimmer.onRequest = ({ system }) =>
      system?.set_relay_state && {
        raw: '{"system":{"set_relay_state":{"err_code":-3}}}',
      };
    for (const [url, body, status, message] of [
      [PLUG, { brightness: 5 }, 400, /does not support brightness/],
      [PLUG, {}, 400, /Nothing to change/],
      [PLUG, { on: 'yes' }, 400, /must be boolean/],
      [PLUG, { color: 'red' }, 400, /additional properties/],
      [STRIP, { on: true, outlet: 4 }, 400, /has no outlet 4/],
      [STRIP, { on: true, outlet: 3 }, 403, /outlet 3, is protected/],
      [STRIP, { on: false }, 403, /outlet of Kasa Desk strip is protected/],
      [DIMMER, { on: true }, 502, /refused it/],
      [urlOf(FAKE_KASA.switch), { on: false }, 503, /^The Kasa device can't/],
      [`${LIST}/resource/default/x`, { on: true }, 404, /no Kasa device/],
    ] as const) {
      const response = await app.patch(url).send(body);
      expect([url, response.status]).toEqual([url, status]);
      expect(response.body.error.message).toMatch(message);
    }
    // All but the two that don't fit the spec.
    expect(audit).toHaveLength(8);
    expect(audit.every(({ ok }) => !ok)).toBe(true);
    const { plug, strip } = fake.devices;
    expect([...plug.commands, ...strip.commands]).toEqual([]);
  });

  it('checks permissions', async () => {
    const { app, audit } = await start(name => name === 'kasa.state.read');
    await app.get(LIST).expect(200);
    await app.patch(PLUG).send({ on: true }).expect(403);
    expect(audit).toEqual([
      expect.objectContaining({ ok: false, error: 'NotAllowedError' }),
    ]);
    await app
      .patch(PLUG)
      .set('Authorization', mockCredentials.service.header())
      .send({ on: true })
      .expect(403);
    await app
      .get(LIST)
      .set('Authorization', mockCredentials.none.header())
      .expect(401);
    expect(fake.devices.plug.commands).toEqual([]);
  });

  it('does not show devices without permission', async () => {
    const { app } = await start(() => false);
    expect((await app.get(LIST)).status).toBe(403);
    expect((await app.get(PLUG)).status).toBe(403);
  });
});
