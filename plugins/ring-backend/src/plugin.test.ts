import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
  TestDatabases,
} from '@backstage/backend-test-utils';
import {
  AuthorizePermissionRequest,
  AuthorizeResult,
} from '@backstage/plugin-permission-common';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  FAKE_RING,
  FakeRing,
  RunningFakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import { Knex } from 'knex';
import request from 'supertest';
import { ringPlugin } from './plugin';

jest.setTimeout(60_000);

const LINK = '/api/ring/link';
const READER = mockCredentials.user('user:default/reader');
const { clientId, clientSecret, doorbell, hmacKey } = FAKE_RING;
const DAY_MS = 24 * 3600_000;

describe('ringPlugin', () => {
  const databases = TestDatabases.create({ ids: ['SQLITE_3'] });
  let fake: FakeRing;
  let ringApi: RunningFakeRing;
  let knex: Knex;
  const stops: Array<() => Promise<void>> = [];

  beforeEach(async () => {
    knex = await databases.init('SQLITE_3');
    fake = new FakeRing();
    ringApi = await fake.listen();
  });
  afterEach(async () => {
    await Promise.all(stops.splice(0).map(stop => stop()));
    await ringApi.close();
  });

  async function start(options: { config?: object } = {}) {
    const audit: object[] = [];
    const publish = jest.fn(async (_: { message: object }) => {});
    const backend = await startTestBackend({
      features: [
        ringPlugin,
        mockServices.database.mock({ getClient: async () => knex }).factory,
        mockServices.rootConfig.factory({
          data: {
            ring: options.config ?? {
              clientId,
              clientSecret,
              hmacKey,
              tokenKey: 'k'.repeat(32),
              apiUrl: ringApi.url,
              admins: ['group:default/Admins'],
              readers: ['user:default/reader'],
            },
          },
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
          authorize: async (
            requests: AuthorizePermissionRequest[],
            { credentials }: any,
          ) =>
            requests.map(({ permission }) => ({
              result:
                credentials.principal.userEntityRef !== 'user:default/reader' ||
                permission.name === 'ring.event.read'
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
    stops.push(() => backend.stop());
    const { server } = backend;
    const url = `http://localhost:${server.port()}`;
    fake.webhookUrl = `${url}/api/ring/webhook`;

    const comeFromRing = async (codes?: number) => {
      const page = new URL(
        await fake.startLink({
          tokenUrl: `${url}/api/ring/oauth/token`,
          linkUrl: `${url}/ring/link`,
          codes,
        }),
      );
      return Object.fromEntries(page.searchParams);
    };
    const claim = (body: object, credentials = mockCredentials.user()) =>
      request(server)
        .post(LINK)
        .set(
          'Authorization',
          mockCredentials.user.header(credentials.principal.userEntityRef),
        )
        .send(body);
    const status = async () =>
      (await request(server).get(LINK)).body.status as string;
    const link = async () => {
      expect((await claim(await comeFromRing())).status).toBe(200);
      publish.mockClear();
      audit.length = 0;
    };
    return { audit, claim, comeFromRing, link, publish, server, status };
  }

  const tokens = async () => [
    ...(await knex('ring_link').whereNotNull('sealed')),
    ...(await knex('ring_unclaimed_links')),
  ];

  it('links an account, and keeps the link over a restart', async () => {
    const { audit, claim, comeFromRing, publish, status } = await start();
    expect(await status()).toBe('not-linked');
    const page = await comeFromRing(2);
    // Not linked by this alone.
    expect(await status()).toBe('not-linked');
    expect(await knex('ring_unclaimed_links')).toHaveLength(1);

    const { body } = await claim(page);
    expect(body).toEqual({ status: 'linked' });
    expect(await knex('ring_unclaimed_links')).toEqual([]);
    expect(JSON.stringify(await tokens())).not.toMatch(/fake|account/);
    expect(audit).toEqual([{ eventId: 'account-link', ok: true }]);
    expect(publish).toHaveBeenCalledWith({
      recipients: {
        type: 'user',
        entityRef: ['group:default/admins', 'user:default/reader'],
      },
      channel: 'ring',
      message: { type: 'link' },
    });

    // It works once.
    expect((await claim(page)).status).toBe(400);
    expect(await status()).toBe('linked');

    await stops.pop()!();
    const again = await start();
    expect(await again.status()).toBe('linked');
  });

  it('only lets an admin link and unlink', async () => {
    const { audit, claim, comeFromRing, link, server, status } = await start();
    const page = await comeFromRing();
    const { status: code, body } = await claim(page, READER);
    expect(code).toBe(403);
    expect(body.error.message).toBe(
      'You are not allowed to manage the Ring account',
    );
    const service = await request(server)
      .post(LINK)
      .set('Authorization', mockCredentials.service.header())
      .send(page);
    expect(service.status).toBe(403);
    expect(await status()).toBe('not-linked');
    expect(audit).toEqual([
      { eventId: 'account-link', ok: false, error: 'NotAllowedError' },
      { eventId: 'account-link', ok: false, error: 'NotAllowedError' },
    ]);

    await link();
    const unlink = await request(server)
      .delete(LINK)
      .set('Authorization', mockCredentials.user.header('user:default/reader'));
    expect(unlink.status).toBe(403);
    expect(await status()).toBe('linked');
  });

  it('refuses a link that is old, from the future or changed', async () => {
    const { claim, comeFromRing, status } = await start();
    const { nonce, time } = await comeFromRing();
    for (const body of [
      { nonce, time: String(Number(time) - 1) },
      { nonce, time: String(Number(time) - 601_000) },
      { nonce, time: String(Number(time) + 60_000) },
      { nonce, time: 'x' },
      { nonce: nonce.slice(1), time },
      { nonce },
    ]) {
      expect((await claim(body)).status).toBe(400);
    }
    expect(await status()).toBe('not-linked');
    expect((await claim({ nonce, time })).status).toBe(200);
  });

  it('takes only codes for its own app, and not too many', async () => {
    const { server } = await start();
    const send = (id: string, code = 'made-up') =>
      request(server)
        .post('/api/ring/oauth/token')
        .type('form')
        .send({ client_id: id, code });
    const fetchSpy = jest.spyOn(global, 'fetch');
    try {
      for (let i = 0; i < 12; i++) {
        expect((await send('another-app')).status).toBe(400);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
      for (let i = 0; i < 10; i++) {
        expect((await send(clientId)).status).toBe(400);
      }
      expect((await send(clientId)).status).toBe(429);
      expect(fetchSpy).toHaveBeenCalledTimes(10);
    } finally {
      fetchSpy.mockRestore();
    }
    const json = await request(server)
      .post('/api/ring/oauth/token')
      .send({ client_id: clientId, code: 'x' });
    expect(json.status).toBe(400);
    expect(await tokens()).toEqual([]);
  });

  it('forgets the tokens when an admin unlinks', async () => {
    const { audit, comeFromRing, link, publish, server, status } =
      await start();
    await link();
    await fake.trigger(doorbell, { type: 'motion' });
    await comeFromRing();
    expect((await request(server).delete(LINK)).status).toBe(204);
    expect(await status()).toBe('not-linked');
    expect(await tokens()).toEqual([]);
    expect(await knex('ring_detections')).toEqual([]);
    expect(audit).toEqual([{ eventId: 'account-unlink', ok: true }]);
    expect(publish).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: { type: 'link' } }),
    );
    // There is nothing to forget any more, which is fine.
    expect((await request(server).delete(LINK)).status).toBe(204);
  });

  it('forgets the tokens when the app is removed at Ring', async () => {
    const { audit, link, status } = await start();
    await link();
    // Of an earlier link of the same account, but it came late.
    await fake.sendWebhook('app_integration_removed', FAKE_RING.accountId, {
      timestamp: Date.now() - 60_000,
    });
    expect(await status()).toBe('linked');
    await fake.unlink();
    expect(await status()).toBe('not-linked');
    expect(await tokens()).toEqual([]);
    expect(audit).toEqual([
      { eventId: 'account-unlink', ok: true, by: 'ring' },
    ]);
  });

  it('says that a link has expired', async () => {
    const { link, status } = await start();
    await link();
    fake.webhookUrl = undefined;
    await fake.unlink();
    expect(await status()).toBe('linked');
    // A day later.
    const now = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.now() + 2 * DAY_MS);
    try {
      await stops.pop()!();
      const again = await start();
      await new Promise(done => setTimeout(done, 200));
      expect(await again.status()).toBe('expired');
    } finally {
      now.mockRestore();
    }
  });

  it('tells what happens once, and keeps what was seen', async () => {
    const { link, publish } = await start();
    const send = (options: object, type = 'motion_detected') =>
      fake.sendWebhook(type, doorbell, { sub_type: 'human' }, options);
    // Nobody linked this account.
    expect(await send({ requestId: 'early' })).toBe(200);
    expect(publish).not.toHaveBeenCalled();

    await link();
    expect(await send({ requestId: '1' })).toBe(200);
    expect(await send({ requestId: '1' })).toBe(200);
    await new Promise(done => setTimeout(done, 50));
    const messages = publish.mock.calls.map(([{ message }]) => message);
    expect(
      messages.filter(message => (message as any).type === 'motion'),
    ).toEqual([{ type: 'motion', deviceId: doorbell }]);
    expect(await knex('ring_detections')).toEqual([
      expect.objectContaining({ device_id: doorbell, detection: 'person' }),
    ]);
  });

  const READER_AUTH = mockCredentials.user.header('user:default/reader');
  const SNAPSHOT = `/api/ring/devices/${doorbell}/snapshot`;

  /** Linked days ago, so there are events. */
  async function startWithEvents() {
    const context = await start();
    const page = await context.comeFromRing();
    expect((await context.claim(page)).status).toBe(200);
    fake.linkedAt = Date.now() - 3 * DAY_MS;
    context.audit.length = 0;
    const get = (path: string, auth = READER_AUTH) =>
      request(context.server).get(path).set('Authorization', auth);
    return { ...context, get };
  }

  it('lists devices and events for readers', async () => {
    const { get } = await startWithEvents();
    const devices = await get('/api/ring/devices');
    expect(devices.body.items.map((device: any) => device.name)).toEqual([
      'Driveway',
      'Front door',
      'Garden',
      'Shed',
    ]);
    const all = await get('/api/ring/events');
    expect(all.body.items).toHaveLength(12);
    expect(all.body.nextCursor).toBeUndefined();
    const some = await get(`/api/ring/events?deviceId=${doorbell}&kind=ding`);
    expect(some.body.items).toHaveLength(2);
  });

  it('says what was seen', async () => {
    const { get } = await startWithEvents();
    await fake.trigger(doorbell, {
      type: 'motion',
      detection: 'person',
      seconds: 0.001,
    });
    await new Promise(done => setTimeout(done, 20));
    const { body } = await get('/api/ring/events');
    expect(body.items[0]).toMatchObject({
      deviceId: doorbell,
      kind: 'motion',
      detections: ['person'],
    });
  });

  it('refuses unknown devices, kinds and cursors', async () => {
    const { get } = await startWithEvents();
    for (const [path, expected] of [
      ['events?deviceId=..', 404],
      ['events?kind=x', 400],
      ['events?cursor=x', 400],
    ] as const) {
      const { status } = await get(`/api/ring/${path}`);
      expect([path, status]).toEqual([path, expected]);
    }
  });

  it('only gives snapshots to those who may see them, and audits it', async () => {
    const { audit, get } = await startWithEvents();
    const admin = mockCredentials.user.header();
    const { body, headers } = await get(SNAPSHOT, admin);
    expect(body.image).toEqual({
      contentType: 'image/jpeg',
      data: expect.stringMatching(/^\/9j\//),
      takenAt: expect.any(String),
    });
    expect(headers['cache-control']).toBe('private, no-store');
    expect(JSON.stringify(body)).not.toContain('security_token');

    const refused = await get(SNAPSHOT);
    expect(refused.status).toBe(403);
    expect(refused.body.error.message).toBe(
      'You are not allowed to see snapshots',
    );
    const service = await get(SNAPSHOT, mockCredentials.service.header());
    expect(service.status).toBe(403);
    const meta = { eventId: 'snapshot-view', deviceId: doorbell };
    const error = 'NotAllowedError';
    expect(audit).toEqual([
      { ...meta, ok: true },
      { ...meta, ok: false, error },
      { ...meta, ok: false, error },
    ]);
  });

  it('says that there is no snapshot, which is no error', async () => {
    const { audit, get } = await startWithEvents();
    const admin = mockCredentials.user.header();
    for (const path of [
      `/api/ring/devices/${FAKE_RING.offlineCamera}/snapshot`,
      // From before the link.
      `${SNAPSHOT}?at=2020-01-01T00%3A00%3A00Z`,
    ]) {
      const { status, body } = await get(path, admin);
      expect([status, body]).toEqual([200, {}]);
    }
    expect(audit).toMatchObject([{ ok: true }, { ok: true }]);
    for (const at of ['x', '2999-01-01T00%3A00%3A00Z']) {
      expect((await get(`${SNAPSHOT}?at=${at}`, admin)).status).toBe(400);
    }
    const unknown = await get('/api/ring/devices/x/snapshot', admin);
    expect(unknown.status).toBe(404);
  });

  it('has no devices or events without a link', async () => {
    const { server } = await start();
    for (const path of ['devices', 'events']) {
      const { status, body } = await request(server).get(`/api/ring/${path}`);
      expect([status, body.error.name]).toEqual([409, 'RingLinkError']);
    }
  });

  it('refuses a webhook that Ring did not sign', async () => {
    const { link, publish, server, status } = await start();
    await link();
    await new Promise(done => setTimeout(done, 50));
    publish.mockClear();
    for (const type of ['motion_detected', 'app_integration_removed']) {
      expect(
        await fake.sendWebhook(type, doorbell, {}, { hmacKey: 'wrong' }),
      ).toBe(401);
    }
    const send = () => request(server).post('/api/ring/webhook');
    expect((await send().send({})).status).toBe(401);
    expect((await send()).status).toBe(401);
    expect(await status()).toBe('linked');
    expect(await knex('ring_webhooks')).toEqual([]);
    expect(await knex('ring_detections')).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('needs a user for all that Ring does not call', async () => {
    const { server } = await start();
    for (const [method, path] of [
      ['get', LINK],
      ['post', LINK],
      ['delete', LINK],
      ['get', '/api/ring/devices'],
      ['get', '/api/ring/events'],
      ['get', SNAPSHOT],
      ['get', '/api/ring/'],
      ['get', '/api/ring/oauth'],
      ['get', '/api/ring/link/webhook'],
    ] as const) {
      const { status } = await request(server)
        [method](path)
        .set('Authorization', mockCredentials.none.header());
      expect([path, status]).toEqual([path, 401]);
    }
  });

  it('does nothing without an app in the config', async () => {
    const { claim, server, status } = await start({ config: {} });
    expect(await status()).toBe('off');
    expect((await claim({ nonce: 'x', time: '1' })).status).toBe(404);
    expect(
      (await request(server).post('/api/ring/webhook').send({})).status,
    ).toBe(404);
  });
});
