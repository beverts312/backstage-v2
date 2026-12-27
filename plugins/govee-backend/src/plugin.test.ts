import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  GoveeEvent,
  goveePermissions,
} from '@beverts312/backstage-plugin-govee-common';
import {
  GoveeService,
  goveeServiceRef,
} from '@beverts312/backstage-plugin-govee-node';
import {
  FAKE_GOVEE,
  FakeGovee,
  RunningFakeGovee,
} from '@beverts312/backstage-plugin-govee-node/testUtils';
import request from 'supertest';
import { goveePlugin } from './plugin';

const urlOf = (id: string) => `/api/govee/lights/${encodeURIComponent(id)}`;
const COLOR = urlOf(FAKE_GOVEE.colorLight);
const WHITE = urlOf(FAKE_GOVEE.whiteLight);

describe('goveePlugin', () => {
  let fake: FakeGovee;
  let cloud: RunningFakeGovee;
  beforeEach(async () => {
    fake = new FakeGovee({ rateLimit: false });
    cloud = await fake.listen();
  });
  afterEach(() => cloud.close());

  async function start(
    options: {
      allow?: (permission: string) => boolean;
      config?: object;
      govee?: GoveeService;
    } = {},
  ) {
    const allow = options.allow ?? (() => true);
    const audit: object[] = [];
    const publish = jest.fn(async () => {});
    const registry = mockServices.permissionsRegistry.mock();
    const { server } = await startTestBackend({
      features: [
        goveePlugin,
        registry.factory,
        mockServices.rootConfig.factory({
          data: options.config ?? {
            govee: { apiKey: FAKE_GOVEE.apiKey, apiUrl: cloud.url },
          },
        }),
        mockServices.auditor.mock({
          createEvent: async ({ eventId, meta }: any) => ({
            success: async (more: any) => {
              audit.push({ eventId, ok: true, ...meta, ...more?.meta });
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
        ...(options.govee
          ? [
              createServiceFactory({
                service: goveeServiceRef,
                deps: {},
                factory: () => options.govee!,
              }),
            ]
          : []),
      ],
    });
    return { app: request(server), audit, publish, registry };
  }

  it('is healthy, and empty, without config', async () => {
    const { app, registry } = await start({ config: {} });
    const health = await app
      .get('/api/govee/health')
      .set('Authorization', mockCredentials.none.header());
    expect(health.body).toEqual({ status: 'ok' });
    const response = await app.get('/api/govee/lights');
    expect(response.body).toEqual({ configured: false, items: [] });
    expect((await app.get(COLOR)).status).toBe(404);
    expect(registry.addPermissions).toHaveBeenCalledWith(goveePermissions);
  });

  it('lists lights with their state', async () => {
    const { app } = await start();
    const { status, body } = await app.get('/api/govee/lights');
    expect(status).toBe(200);
    expect(body.configured).toBe(true);
    expect(body.items).toHaveLength(4);
    expect(body.items[0]).toEqual({
      deviceId: FAKE_GOVEE.colorLight,
      name: 'TV backlight',
      model: 'H6199',
      capabilities: {
        brightness: true,
        color: true,
        temperature: { min: 2000, max: 9000 },
      },
      state: { on: true, brightness: 50, color: '#ff0000', reachable: true },
    });
    expect(body.items[3].state.reachable).toBe(false);
  });

  it('gets and changes one light, audits it, and sends a signal', async () => {
    const { app, audit, publish } = await start();
    expect((await app.get(COLOR)).body).toMatchObject({
      name: 'TV backlight',
      state: { on: true },
    });
    const change = { brightness: 20, color: '#0000ff' };
    const response = await app.patch(COLOR).send(change);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: 'TV backlight',
      state: { on: true, ...change },
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        deviceId: FAKE_GOVEE.colorLight,
        change,
        user: 'user:default/mock',
        name: 'TV backlight',
      },
    ]);
    // It says which light, but not its state.
    expect(publish.mock.calls).toEqual([
      [
        {
          recipients: { type: 'broadcast' },
          channel: 'govee',
          message: { type: 'state', deviceIds: [FAKE_GOVEE.colorLight] },
        },
      ],
    ]);
  });

  it('sends a signal for what the service notices', async () => {
    let emit!: (event: GoveeEvent) => void;
    const { publish } = await start({
      govee: {
        subscribe: (listener: typeof emit) => {
          emit = listener;
          return () => {};
        },
      } as Partial<GoveeService> as GoveeService,
    });
    publish.mockRejectedValueOnce(new Error('must not matter'));
    emit({ type: 'lights' });
    emit({ type: 'state', deviceIds: ['a'] });
    expect(publish.mock.calls.flat()).toEqual([
      expect.objectContaining({ message: { type: 'lights' } }),
      expect.objectContaining({ message: { type: 'state', deviceIds: ['a'] } }),
    ]);
  });

  it('checks permissions, and audits refused changes', async () => {
    const readOnly = await start({
      allow: name => name === 'govee.state.read',
    });
    expect((await readOnly.app.get(COLOR)).status).toBe(200);
    const refused = await readOnly.app.patch(COLOR).send({ on: false });
    expect(refused.status).toBe(403);
    expect(fake.commands).toEqual([]);
    expect(readOnly.audit).toEqual([
      expect.objectContaining({ ok: false, error: 'NotAllowedError' }),
    ]);

    const nothing = await start({ allow: () => false });
    expect((await nothing.app.get(COLOR)).status).toBe(403);
    expect((await nothing.app.get('/api/govee/lights')).status).toBe(403);
  });

  it('needs a user to change lights, and someone to see them', async () => {
    const { app } = await start();
    const none = mockCredentials.none.header();
    const service = mockCredentials.service.header();
    const statuses = [
      await app.get('/api/govee/lights').set('Authorization', none),
      await app.patch(COLOR).set('Authorization', none).send({ on: false }),
      await app.patch(COLOR).set('Authorization', service).send({ on: false }),
    ].map(({ status }) => status);
    expect(statuses).toEqual([401, 401, 403]);
    expect(fake.commands).toEqual([]);
  });

  it.each([
    ['nothing', COLOR, {}, /Nothing to change/],
    ['an unknown field', COLOR, { dim: 1 }, /./],
    ['a wrong type', COLOR, { on: 'yes' }, /./],
    ['a brightness of 0', COLOR, { brightness: 0 }, /./],
    ['a bad color', COLOR, { color: 'red' }, /./],
    [
      'color and temperature',
      COLOR,
      { color: '#ff0000', temperature: 2700 },
      /not both/,
    ],
    [
      'what the light cannot do',
      WHITE,
      { color: '#ff0000' },
      /does not support color/,
    ],
  ])('rejects %s', async (_, url, change, message) => {
    const { app } = await start();
    const response = await app.patch(url).send(change);
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(message);
    expect(fake.commands).toEqual([]);
  });

  it('gives 404 for what is not a light', async () => {
    const { app } = await start();
    expect((await app.get(urlOf('nope'))).status).toBe(404);
    const thermometer = urlOf(FAKE_GOVEE.thermometer);
    expect((await app.patch(thermometer).send({ on: true })).status).toBe(404);
  });

  it('gives 502 when Govee cannot reach the light', async () => {
    const { app } = await start();
    const response = await app
      .patch(urlOf(FAKE_GOVEE.offlineLight))
      .send({ on: false });
    expect(response.status).toBe(502);
    expect(response.body.error.message).toMatch(/Device is offline/);
  });

  it('gives 503 when Govee is unreachable, without saying why', async () => {
    await cloud.close();
    const { app } = await start();
    for (const response of [
      await app.get('/api/govee/lights'),
      await app.get(COLOR),
      await app.patch(COLOR).send({ on: false }),
    ]) {
      expect(response.status).toBe(503);
      expect(response.body.error.message).toBe('Govee is not available');
      expect(response.text).not.toContain('127.0.0.1');
    }
  });

  it('gives 429 after too many requests, and says how long', async () => {
    const { app } = await start();
    await app.get(COLOR);
    await app.get(WHITE);
    fake.refuseRequests(1, { retryAfterSeconds: 120 });
    const change = await app.patch(COLOR).send({ on: false });
    expect(change.status).toBe(429);
    expect(change.body.error.message).toMatch(/Try again in 120 seconds/);
    // Part of the change can have worked, so its state is not known now.
    expect((await app.get(COLOR)).status).toBe(429);

    // What is known is still listed.
    const { status, body } = await app.get('/api/govee/lights');
    expect(status).toBe(200);
    expect(body.items.map((l: any) => l.state?.on)).toEqual([
      undefined,
      undefined,
      false,
      undefined,
    ]);
  });
});
