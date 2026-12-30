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
