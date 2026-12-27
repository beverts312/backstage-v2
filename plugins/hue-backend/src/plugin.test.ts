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
  FAKE_HUE,
  FakeHueBridge,
  RunningFakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';
import request from 'supertest';
import { huePlugin } from './plugin';

const urlOf = (id: string, bridge = 'home') =>
  `/api/hue/bridges/${bridge}/resources/${id}`;
const COLOR = urlOf(FAKE_HUE.colorLight);
const PLUG = urlOf(FAKE_HUE.plug);

describe('huePlugin', () => {
  let fake: FakeHueBridge;
  let bridge: RunningFakeHueBridge;
  beforeEach(async () => {
    fake = new FakeHueBridge({ eventIntervalMs: 20 });
    bridge = await fake.listen();
  });
  afterEach(() => bridge.close());

  async function start(
    options: { allow?: (permission: string) => boolean; config?: object } = {},
  ) {
    const allow = options.allow ?? (() => true);
    const audit: object[] = [];
    const publish = jest.fn(async () => {});
    const { server } = await startTestBackend({
      features: [
        huePlugin,
        mockServices.rootConfig.factory({
          data: options.config ?? {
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
      ],
    });
    return { app: request(server), audit, publish };
  }

  it('is healthy, and empty, without config', async () => {
    const { app } = await start({ config: {} });
    const health = await app
      .get('/api/hue/health')
      .set('Authorization', mockCredentials.none.header());
    expect(health.body).toEqual({ status: 'ok' });
    const response = await app.get('/api/hue/resources');
    expect(response.body).toEqual({ bridges: [], items: [] });
  });

  it('lists resources with their state', async () => {
    const { app } = await start();
    const { status, body } = await app.get('/api/hue/resources');
    expect(status).toBe(200);
    expect(body.bridges).toEqual([{ name: 'home', connection: 'connected' }]);
    expect(body.items).toHaveLength(8);
    const find = (id: string) =>
      body.items.find((item: any) => item.resourceId === id);
    expect(find(FAKE_HUE.colorLight)).toMatchObject({
      type: 'light',
      name: 'Desk lamp',
      capabilities: { brightness: true, color: true },
      state: { on: true, brightness: 60, reachable: true },
    });
    expect(find(FAKE_HUE.unreachableLight).state.reachable).toBe(false);
    expect(find(FAKE_HUE.dimmerSwitch).state).toBeUndefined();
  });

  it('gets and changes one light, and audits the change', async () => {
    const { app, audit } = await start();
    const before = await app.get(COLOR);
    expect(before.body).toMatchObject({ name: 'Desk lamp', type: 'light' });
    const change = { brightness: 20, color: '#ff0000' };
    const response = await app.patch(COLOR).send(change);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: 'Desk lamp',
      state: { on: true, brightness: 20, color: expect.stringMatching(/^#f/) },
    });
    expect(audit).toEqual([
      {
        eventId: 'state-change',
        ok: true,
        bridge: 'home',
        resourceId: FAKE_HUE.colorLight,
        change,
        user: 'user:default/mock',
        name: 'Desk lamp',
      },
    ]);
  });

  it('checks permissions, and audits refused changes', async () => {
    const readOnly = await start({ allow: name => name === 'hue.state.read' });
    expect((await readOnly.app.get(COLOR)).status).toBe(200);
    const refused = await readOnly.app.patch(COLOR).send({ on: false });
    expect(refused.status).toBe(403);
    expect(fake.commands).toEqual([]);
    expect(readOnly.audit).toEqual([
      expect.objectContaining({
        ok: false,
        error: 'NotAllowedError',
        resourceId: FAKE_HUE.colorLight,
        change: { on: false },
      }),
    ]);

    const nothing = await start({ allow: () => false });
    expect((await nothing.app.get(COLOR)).status).toBe(403);
    expect((await nothing.app.get('/api/hue/resources')).status).toBe(403);
  });

  it('needs a user to change lights, and someone to see them', async () => {
    const { app } = await start();
    const none = mockCredentials.none.header();
    const service = mockCredentials.service.header();
    const change = { on: false };
    expect(
      (await app.get('/api/hue/resources').set('Authorization', none)).status,
    ).toBe(401);
    expect(
      (await app.patch(PLUG).set('Authorization', none).send(change)).status,
    ).toBe(401);
    expect(
      (await app.patch(PLUG).set('Authorization', service).send(change)).status,
    ).toBe(403);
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
      'what a plug cannot do',
      PLUG,
      { brightness: 50 },
      /does not support brightness/,
    ],
    [
      'control of a switch',
      urlOf(FAKE_HUE.dimmerSwitch),
      { on: true },
      /is not a light/,
    ],
  ])('rejects %s', async (_, url, change, message) => {
    const { app } = await start();
    const response = await app.patch(url).send(change);
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(message);
    expect(fake.commands).toEqual([]);
  });

  it('gives 404 for what is not there', async () => {
    const { app } = await start();
    expect((await app.get(urlOf('nope'))).status).toBe(404);
    expect((await app.get(urlOf(FAKE_HUE.plug, 'work'))).status).toBe(404);
    expect((await app.patch(urlOf('nope')).send({ on: true })).status).toBe(
      404,
    );
  });

  it('gives 502 when the bridge could not reach the light', async () => {
    const { app } = await start();
    const response = await app
      .patch(urlOf(FAKE_HUE.unreachableLight))
      .send({ on: false });
    expect(response.status).toBe(502);
    expect(response.body.error.message).toMatch(/communication issues/);
  });

  it('gives 503 when the bridge is offline, without its address', async () => {
    await bridge.close();
    const { app } = await start();
    for (const response of [
      await app.get(COLOR),
      await app.patch(COLOR).send({ on: false }),
    ]) {
      expect(response.status).toBe(503);
      expect(response.body.error.message).toBe("Hue bridge 'home' is offline");
      expect(response.text).not.toContain('127.0.0.1');
    }
    const list = await app.get('/api/hue/resources');
    expect(list.status).toBe(200);
    expect(list.body).toEqual({
      bridges: [{ name: 'home', connection: 'offline' }],
      items: [],
    });
  });

  it('sends a signal when a light changes, without its state', async () => {
    const { app, publish } = await start();
    await app.get(COLOR);
    publish.mockClear();
    fake.changeLight(FAKE_HUE.whiteLight, { on: { on: true } });
    const deadline = Date.now() + 5000;
    while (!publish.mock.calls.length && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(publish.mock.calls).toEqual([
      [
        {
          recipients: { type: 'broadcast' },
          channel: 'hue',
          message: {
            type: 'state',
            bridge: 'home',
            resourceIds: [FAKE_HUE.whiteLight, FAKE_HUE.room],
          },
        },
      ],
    ]);
  });
});
