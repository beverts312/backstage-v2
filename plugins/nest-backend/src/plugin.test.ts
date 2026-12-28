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
  DefaultApiClient,
  NestEvent,
  nestPermissions,
} from '@beverts312/backstage-plugin-nest-common';
import {
  NestService,
  nestServiceRef,
} from '@beverts312/backstage-plugin-nest-node';
import {
  FAKE_NEST,
  FakeNest,
  FakeNestOptions,
  RunningFakeNest,
} from '@beverts312/backstage-plugin-nest-node/testUtils';
import request from 'supertest';
import { nestPlugin } from './plugin';

const LIST = '/api/nest/thermostats';
const urlOf = (id: string) => `${LIST}/${encodeURIComponent(id)}`;
const HEAT_COOL = urlOf(FAKE_NEST.heatCool);
const HEAT_ONLY = urlOf(FAKE_NEST.heatOnly);
const OFFLINE = urlOf(FAKE_NEST.offline);

describe('nestPlugin', () => {
  let fake: FakeNest;
  let google: RunningFakeNest;

  async function connect(options: FakeNestOptions = {}) {
    fake = new FakeNest({
      rateLimit: false,
      eventDelayMs: 0,
      pullWaitMs: 50,
      ...options,
    });
    google = await fake.listen();
  }
  beforeEach(() => connect());
  afterEach(() => google.close());

  async function start(
    options: {
      allow?: (permission: string) => boolean;
      config?: object;
      events?: boolean;
      nest?: NestService;
    } = {},
  ) {
    const allow = options.allow ?? (() => true);
    const audit: object[] = [];
    const publish = jest.fn(async (_: { message: object }) => {});
    const registry = mockServices.permissionsRegistry.mock();
    const { projectId, clientId, clientSecret, refreshToken, subscription } =
      FAKE_NEST;
    const { server } = await startTestBackend({
      features: [
        nestPlugin,
        registry.factory,
        mockServices.rootConfig.factory({
          data: options.config ?? {
            nest: {
              projectId,
              clientId,
              clientSecret,
              refreshToken,
              apiUrl: google.url,
              ...(options.events && { events: { subscription } }),
            },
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
        ...(options.nest
          ? [
              createServiceFactory({
                service: nestServiceRef,
                deps: {},
                factory: () => options.nest!,
              }),
            ]
          : []),
      ],
    });
    return {
      app: request(server),
      audit,
      port: server.port(),
      publish,
      registry,
    };
  }

  it('is healthy, and empty, without config', async () => {
    const { app, registry } = await start({ config: {} });
    const health = await app
      .get('/api/nest/health')
      .set('Authorization', mockCredentials.none.header());
    expect(health.body).toEqual({ status: 'ok' });
    expect((await app.get(LIST)).body).toEqual({
      configured: false,
      items: [],
    });
    expect((await app.get(HEAT_COOL)).status).toBe(404);
    expect(registry.addPermissions).toHaveBeenCalledWith(nestPermissions);
  });

  it('lists thermostats with their state', async () => {
    const { app } = await start();
    const { status, body } = await app.get(LIST);
    expect(status).toBe(200);
    expect(body.configured).toBe(true);
    expect(body.items).toHaveLength(3);
    expect(body.items[0]).toEqual({
      type: 'thermostat',
      deviceId: FAKE_NEST.heatCool,
      name: 'Living room',
      room: 'Living room',
      scale: 'fahrenheit',
      modes: ['heat', 'cool', 'heat-cool', 'off'],
      eco: true,
      limits: { minCelsius: 10, maxCelsius: 30 },
      state: {
        reachable: true,
        temperatureCelsius: 19.199997,
        humidityPercent: 23,
        mode: 'heat-cool',
        eco: false,
        hvac: 'off',
        heatCelsius: 17.926147,
        coolCelsius: 24.011658,
      },
    });
    expect(body.items[2].state.reachable).toBe(false);
  });

  it('gets and changes one through the client, audits it, and sends a signal', async () => {
    const { audit, port, publish } = await start();
    const client = new DefaultApiClient({
      discoveryApi: {
        getBaseUrl: async () => `http://localhost:${port}/api/nest`,
      },
    });
    const deviceId = FAKE_NEST.heatOnly;
    const got = await client.getThermostat({ path: { deviceId } });
    expect(await got.json()).toMatchObject({
      name: 'Upstairs',
      state: { heatCelsius: 20 },
    });
    const change = { heatCelsius: 21.5 };
    const changed = await client.changeState({
      path: { deviceId },
      body: change,
    });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({
      name: 'Upstairs',
      state: { mode: 'heat', ...change },
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        deviceId,
        change,
        user: 'user:default/mock',
        name: 'Upstairs',
      },
    ]);
    // It says which thermostat, but not its state.
    expect(publish.mock.calls).toEqual([
      [
        {
          recipients: { type: 'broadcast' },
          channel: 'nest',
          message: { type: 'state', deviceIds: [deviceId] },
        },
      ],
    ]);
  });

  it('sends a signal for a change made on the thermostat', async () => {
    const { app, publish } = await start({ events: true });
    await app.get(LIST);
    const published = new Promise<object>(resolve => {
      publish.mockImplementation(async ({ message }) => resolve(message));
    });
    fake.changeThermostat(FAKE_NEST.heatCool, { eco: 'MANUAL_ECO' });
    expect(await published).toEqual({
      type: 'state',
      deviceIds: [FAKE_NEST.heatCool],
    });
    expect((await app.get(HEAT_COOL)).body.state.eco).toBe(true);
  });

  it('asks Google for nothing more while pages are open', async () => {
    const { app } = await start({ events: true });
    const handle = jest.spyOn(fake as any, 'handle');
    // For events, it asks all the time, with or without pages.
    const asked = () =>
      handle.mock.calls
        .map(([{ url }]: any) => url as string)
        .filter(url => !url.includes(':pull'));
    await app.get(LIST).expect(200);
    const before = asked().length;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) {
      await Promise.all(
        [LIST, HEAT_COOL, HEAT_ONLY, OFFLINE].map(url =>
          app.get(url).expect(200),
        ),
      );
    }
    expect(asked()).toHaveLength(before);
  });

  it('goes on after a signal that could not be sent', async () => {
    let emit!: (event: NestEvent) => void;
    const { publish } = await start({
      nest: {
        subscribe: (listener: typeof emit) => {
          emit = listener;
          return () => {};
        },
      } as Partial<NestService> as NestService,
    });
    publish.mockRejectedValueOnce(new Error('must not matter'));
    emit({ type: 'devices' });
    emit({ type: 'state', deviceIds: ['a'] });
    expect(publish.mock.calls.flat()).toEqual([
      expect.objectContaining({ message: { type: 'devices' } }),
      expect.objectContaining({ message: { type: 'state', deviceIds: ['a'] } }),
    ]);
  });

  it('checks permissions, and audits refused changes', async () => {
    const readOnly = await start({ allow: name => name === 'nest.state.read' });
    expect((await readOnly.app.get(HEAT_ONLY)).status).toBe(200);
    const refused = await readOnly.app
      .patch(HEAT_ONLY)
      .send({ heatCelsius: 21 });
    expect(refused.status).toBe(403);
    expect(fake.commands).toEqual([]);
    expect(readOnly.audit).toEqual([
      expect.objectContaining({ ok: false, error: 'NotAllowedError' }),
    ]);

    const nothing = await start({ allow: () => false });
    expect((await nothing.app.get(HEAT_ONLY)).status).toBe(403);
    expect((await nothing.app.get(LIST)).status).toBe(403);
  });

  it('needs a user to change thermostats, and someone to see them', async () => {
    const { app } = await start();
    const none = mockCredentials.none.header();
    const service = mockCredentials.service.header();
    const change = { eco: true };
    const statuses = [
      await app.get(LIST).set('Authorization', none),
      await app.patch(HEAT_ONLY).set('Authorization', none).send(change),
      await app.patch(HEAT_ONLY).set('Authorization', service).send(change),
    ].map(({ status }) => status);
    expect(statuses).toEqual([401, 401, 403]);
    expect(fake.commands).toEqual([]);
  });

  it.each([
    ['nothing', HEAT_ONLY, {}, /Nothing to change/],
    ['an unknown field', HEAT_ONLY, { fan: true }, /./],
    ['a wrong type', HEAT_ONLY, { eco: 'yes' }, /./],
    ['an unknown mode', HEAT_ONLY, { mode: 'warm' }, /./],
    ['too warm', HEAT_ONLY, { heatCelsius: 31 }, /from 10 to 30 °C/],
    ['too cold', HEAT_ONLY, { heatCelsius: 9 }, /from 10 to 30 °C/],
    ['a mode it does not have', HEAT_ONLY, { mode: 'cool' }, /not support/],
    [
      'a temperature the mode does not use',
      HEAT_ONLY,
      { coolCelsius: 25 },
      /in the mode heat/,
    ],
    [
      'a temperature while it is off',
      OFFLINE,
      { heatCelsius: 20 },
      /in the mode off/,
    ],
    [
      'heating above where it cools',
      HEAT_COOL,
      { heatCelsius: 25 },
      /higher temperature/,
    ],
  ])('rejects %s', async (_, url, change, message) => {
    const { app } = await start();
    const response = await app.patch(url).send(change);
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(message);
    expect(fake.commands).toEqual([]);
  });

  it('says that a temperature needs eco off, and can do both', async () => {
    const { app } = await start();
    fake.changeThermostat(FAKE_NEST.heatOnly, { eco: 'MANUAL_ECO' });
    const refused = await app.patch(HEAT_ONLY).send({ heatCelsius: 21 });
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toMatch(/is in eco. Set eco to false/);
    const change = { eco: false, heatCelsius: 21 };
    const { status, body } = await app.patch(HEAT_ONLY).send(change);
    expect(status).toBe(200);
    expect(body.state).toMatchObject(change);
  });

  it('gives 404 for what is not a thermostat', async () => {
    const { app } = await start();
    expect((await app.get(urlOf('nope'))).status).toBe(404);
    const camera = await app.patch(urlOf(FAKE_NEST.camera)).send({ eco: true });
    expect(camera.status).toBe(404);
  });

  it('gives 502 when the thermostat is offline', async () => {
    const { app } = await start();
    const response = await app.patch(OFFLINE).send({ mode: 'heat' });
    expect(response.status).toBe(502);
    expect(response.body.error.message).toMatch(/offline/);
  });

  it('gives 503 when Nest is unreachable, without saying why', async () => {
    await google.close();
    const { app } = await start();
    for (const response of [
      await app.get(LIST),
      await app.get(HEAT_ONLY),
      await app.patch(HEAT_ONLY).send({ eco: true }),
    ]) {
      expect(response.status).toBe(503);
      expect(response.body.error.message).toBe('Nest is not available');
      expect(response.text).not.toContain('127.0.0.1');
    }
  });

  it('gives 429 when Google says there were too many requests', async () => {
    const { app } = await start();
    await app.get(LIST);
    fake.refuseRequests(1, { retryAfterSeconds: 120 });
    const response = await app.patch(HEAT_ONLY).send({ heatCelsius: 21 });
    expect(response.status).toBe(429);
    expect(response.body.error.message).toMatch(/Try again in 120 seconds/);
  });

  it('gives 429 when the limit of a thermostat is used up', async () => {
    const { app, audit } = await start();
    const statuses: number[] = [];
    let last;
    for (let i = 0; i < 6; i++) {
      last = await app.patch(HEAT_ONLY).send({ heatCelsius: 20 + i / 2 });
      statuses.push(last.status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(last!.body.error.message).toMatch(/Try again in \d+ seconds/);
    expect(fake.commands).toHaveLength(5);
    expect(audit[5]).toMatchObject({ ok: false, error: 'NestRateLimitError' });
  });
});
