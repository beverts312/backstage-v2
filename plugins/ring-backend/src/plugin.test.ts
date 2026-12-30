import {
  coreServices,
  createBackendPlugin,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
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
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { signalsServiceRef } from '@backstage/plugin-signals-node';
import {
  FAKE_RING,
  FakeRing,
  RunningFakeRing,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import {
  createInMemoryStorageService,
  storageServiceRef,
} from '@beverts312/backstage-plugin-storage-node';
import express from 'express';
import { Knex } from 'knex';
import request from 'supertest';
import { ringPlugin } from './plugin';

jest.setTimeout(60_000);

const LINK = '/api/ring/link';
const READER = mockCredentials.user('user:default/reader');
const { clientId, clientSecret, doorbell, hmacKey } = FAKE_RING;
const DAY_MS = 24 * 3600_000;

const BUCKET = 'resource:default/recordings';
const bucketEntity = (
  name: string,
  spec: { [key: string]: string | boolean },
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name },
  spec: { type: 'bucket', owner: 'me', ...spec },
});
const BUCKETS = [
  bucketEntity('recordings', { vendor: 'google', externalId: 'recordings-1' }),
  bucketEntity('website', {
    vendor: 'google',
    externalId: 'website-1',
    publicAccess: true,
  }),
  bucketEntity('nas', {
    type: 'filesystem',
    mounts: [{ by: 'component:default/backstage', path: '/media' }],
  } as object as { [key: string]: string }),
  // Can't be used.
  bucketEntity('other-nas', {
    type: 'filesystem',
    mounts: [{ by: 'component:default/backstage', path: '/etc' }],
  } as object as { [key: string]: string }),
  bucketEntity('elsewhere', { vendor: 'azure', externalId: 'x' }),
];

const NEW_ASSET = 'mediaasset:default/new';
const OTHERS: Entity[] = [
  {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: 'ring-doorbell-1',
      title: 'Front door',
      annotations: { 'ring.beverts312.io/device-id': doorbell },
    },
    spec: { type: 'ring-doorbell' },
  },
  // In the catalog already, so that workflows start.
  {
    apiVersion: 'media.beverts312.io/v1alpha1',
    kind: 'MediaAsset',
    metadata: { name: 'new' },
    spec: { files: [] },
  },
];

/** What the media backend was asked, by whom. */
function createFakeMedia() {
  const calls: Array<{ user: string; path: string; body?: any }> = [];
  const answer = {
    isPublic: false,
    importStatus: 201,
    workflowStatus: 200,
  };
  const fail = (res: express.Response, status: number) =>
    res.status(status).json({
      error: { name: 'NotAllowedError', message: 'Not you' },
      response: { statusCode: status },
    });
  const plugin = createBackendPlugin({
    pluginId: 'media',
    register(env) {
      env.registerInit({
        deps: {
          httpAuth: coreServices.httpAuth,
          httpRouter: coreServices.httpRouter,
        },
        async init({ httpAuth, httpRouter }) {
          const router = express.Router();
          router.use(express.json());
          router.use(async (req, _res, next) => {
            const { principal } = await httpAuth.credentials(req, {
              allow: ['user'],
            });
            calls.push({
              user: principal.userEntityRef,
              path: `${req.method} ${req.url}`,
              ...(req.method === 'POST' && { body: req.body }),
            });
            next();
          });
          router.get('/imports', (_req, res) => {
            res.json({
              isPublic: answer.isPublic,
              target: 'x',
              workflows: ['proxy', 'thumbnail', 'metadata'].map(id => ({
                id,
                title: `Make ${id}`,
                types: ['video'],
              })),
            });
          });
          router.post('/imports', (_req, res) => {
            if (answer.importStatus !== 201) {
              fail(res, answer.importStatus);
              return;
            }
            res.status(201).json({ entityRef: NEW_ASSET, source: 'x' });
          });
          router.post('/workflows/:namespace/:name/:id', (_req, res) => {
            if (answer.workflowStatus !== 200) {
              fail(res, answer.workflowStatus);
              return;
            }
            res.json({});
          });
          httpRouter.use(router);
        },
      });
    },
  });
  return { answer, calls, plugin };
}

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

  async function start(options: { config?: object; denied?: string } = {}) {
    const storage = createInMemoryStorageService({
      maxUploadBytes: 100_000_000,
      config: new ConfigReader({
        storage: {
          mounts: {
            entity: 'component:default/backstage',
            paths: [{ path: '/media' }],
          },
        },
      }),
    });
    const audit: object[] = [];
    const media = createFakeMedia();
    const publish = jest.fn(async (_: { message: object }) => {});
    const backend = await startTestBackend({
      features: [
        ringPlugin,
        media.plugin,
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
              export: { bucket: 'recordings', folder: '/home/cameras/' },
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
                permission.name !== options.denied &&
                (credentials.principal.userEntityRef !==
                  'user:default/reader' ||
                  permission.name === 'ring.event.read')
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
        createServiceFactory({
          service: signalsServiceRef,
          deps: {},
          factory: () => ({ publish }),
        }),
        createServiceFactory({
          service: storageServiceRef,
          deps: {},
          factory: () => storage,
        }),
        catalogServiceMock.factory({ entities: [...BUCKETS, ...OTHERS] }),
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
    return {
      audit,
      claim,
      comeFromRing,
      link,
      media,
      publish,
      server,
      status,
      storage,
    };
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
  async function startWithEvents(options: { denied?: string } = {}) {
    const context = await start(options);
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
      'You are not allowed to see snapshots and live video',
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

  describe('live video', () => {
    const OFFER = 'v=0\r\na=recvonly\r\n';
    const OTHER = 'user:default/other';

    async function startWithLive() {
      const context = await startWithEvents();
      const watch = (
        {
          device = doorbell,
          ...body
        }: { device?: string; follows?: string } = {},
        user?: string,
      ) =>
        request(context.server)
          .post(`/api/ring/devices/${device}/live`)
          .set('Authorization', mockCredentials.user.header(user))
          .send({ offer: OFFER, ...body });
      const end = (id: string, user?: string) =>
        request(context.server)
          .delete(`/api/ring/live/${id}`)
          .set('Authorization', mockCredentials.user.header(user));
      return { ...context, end, watch };
    }
    const audited = (ok: boolean, deviceId: string = doorbell) =>
      expect.objectContaining({ eventId: 'live-view', deviceId, ok });

    it('starts it, and keeps what is of Ring in the backend', async () => {
      const { audit, end, watch } = await startWithLive();
      const { body, status } = await watch();
      expect(status).toBe(201);
      expect(body).toEqual({
        id: expect.any(String),
        answer: 'v=0\r\na=sendonly\r\n',
        durationMs: 60_000,
      });
      expect(audit).toEqual([audited(true)]);
      expect(fake.liveCount).toBe(1);
      const battery = await watch({ device: FAKE_RING.batteryCamera });
      expect(battery.body.durationMs).toBe(30_000);
      // Only their own.
      expect((await end(body.id, OTHER)).status).toBe(204);
      expect(fake.liveCount).toBe(2);
      expect((await end(body.id)).status).toBe(204);
      expect((await end(body.id)).status).toBe(204);
      expect(fake.liveCount).toBe(1);
    });

    it('audits who watches on only once', async () => {
      const { audit, end, watch } = await startWithLive();
      const { body: first } = await watch();
      const { body: second } = await watch({ follows: first.id });
      await end(first.id);
      expect((await watch({ follows: second.id })).status).toBe(201);
      expect((await watch({ follows: first.id })).status).toBe(201);
      expect(audit).toEqual([audited(true)]);
      // These follow nothing of theirs.
      await watch({ follows: 'x' });
      await watch({ follows: first.id }, OTHER);
      await watch({ follows: first.id, device: FAKE_RING.wiredCamera });
      expect(audit).toEqual([
        audited(true),
        audited(true),
        audited(true),
        audited(true, FAKE_RING.wiredCamera),
      ]);
    });

    it('refuses readers, services, and what can not be watched', async () => {
      const { audit, server, watch } = await startWithLive();
      const refused = await watch({}, 'user:default/reader');
      expect(refused.status).toBe(403);
      const service = await request(server)
        .post(`/api/ring/devices/${doorbell}/live`)
        .set('Authorization', mockCredentials.service.header())
        .send({ offer: OFFER });
      expect(service.status).toBe(403);
      expect((await watch({ device: 'x' })).status).toBe(404);
      const offline = await watch({ device: FAKE_RING.offlineCamera });
      expect(offline.status).toBe(503);
      expect(offline.body.error.message).toBe('The device is offline');
      expect(audit).toHaveLength(4);
      expect(audit).not.toContainEqual(expect.objectContaining({ ok: true }));
      expect(fake.liveCount).toBe(0);
    });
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

  const EXPORTS = '/api/ring/exports';

  async function startWithExports(options: { denied?: string } = {}) {
    const context = await startWithEvents(options);
    const { body } = await context.get(
      `/api/ring/events?deviceId=${doorbell}`,
      mockCredentials.user.header(),
    );
    const events = body.items
      .slice(0, 2)
      .map(({ id, deviceId, kind, start: from, end }: any) => ({
        id,
        deviceId,
        kind,
        start: from,
        end,
      }));
    const post = (body_: object = {}, auth = mockCredentials.user.header()) =>
      request(context.server)
        .post(EXPORTS)
        .set('Authorization', auth)
        .send({
          bucketRef: BUCKET,
          folder: 'ring',
          audio: true,
          events,
          ...body_,
        });
    const until = async (status: string) => {
      for (let i = 0; i < 200; i++) {
        const { items } = (
          await context.get(EXPORTS, mockCredentials.user.header())
        ).body;
        if (
          items.length &&
          items.every((item: any) => item.status === status)
        ) {
          return items;
        }
        await new Promise(done => setTimeout(done, 20));
      }
      throw new Error(`Not ${status}`);
    };
    return { ...context, events, post, until };
  }

  it('exports recordings once, and says so next to the events', async () => {
    const { audit, get, post, publish, storage, until } =
      await startWithExports();
    const { status, body } = await post();
    expect(status).toBe(200);
    expect(body.items).toHaveLength(2);
    expect(body.existing).toEqual([]);
    const [item] = await until('done');
    expect(item).toMatchObject({
      bucketRef: BUCKET,
      files: [
        {
          key: expect.stringMatching(/^ring\/front-door\/20\d\d\/.+\.mp4$/),
          isPartial: false,
          start: item.start,
        },
      ],
    });
    expect(item).not.toHaveProperty('target');
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({ message: { type: 'export' } }),
    );
    expect(audit).toEqual([
      {
        eventId: 'recording-export',
        ok: true,
        bucketRef: BUCKET,
        recordings: [
          { deviceId: doorbell, start: expect.any(String) },
          { deviceId: doorbell, start: expect.any(String) },
        ],
      },
    ]);
    const path = `/api/ring/events?deviceId=${doorbell}`;
    const seen = (await get(path, mockCredentials.user.header())).body.items;
    expect(seen[0].export.status).toBe('done');
    expect(seen[2]).not.toHaveProperty('export');
    // Readers don't see it.
    expect((await get(path)).body.items[0]).not.toHaveProperty('export');

    const bucket = await storage.connect({
      vendor: 'google',
      bucket: 'recordings-1',
    });
    const count = async () =>
      (await bucket.list({ prefix: '', recursive: true })).objects.length;
    expect(await count()).toBe(2);
    // Also to somewhere else.
    const again = await post({ folder: 'other' });
    expect(again.body.existing).toHaveLength(2);
    expect(
      again.body.items.find(({ id }: any) => id === item.id).files,
    ).toEqual(item.files);
    // Unless someone deleted the file.
    await bucket.delete(item.files[0].key);
    expect((await post()).body.existing).toHaveLength(1);
    await until('done');
    expect(await count()).toBe(2);
  });

  describe('import', () => {
    async function startWithImport() {
      const context = await startWithExports();
      const [first] = context.events;
      const add = (body: object = {}) =>
        context.post({
          importAssets: true,
          events: [{ ...first, title: 'motion, 1 May' }],
          ...body,
        });
      const untilImport = async (status: string) => {
        for (let i = 0; i < 300; i++) {
          const { items } = (
            await context.get(EXPORTS, mockCredentials.user.header())
          ).body;
          if (items[0]?.import?.status === status) {
            return items[0];
          }
          await new Promise(done => setTimeout(done, 20));
        }
        throw new Error(`Not ${status}`);
      };
      return { ...context, add, first, untilImport };
    }

    it('makes assets as the user, and starts workflows on them', async () => {
      const { add, first, media, untilImport } = await startWithImport();
      const { body } = await add();
      expect(body.items[0].import).toEqual({ status: 'waiting' });
      const item = await untilImport('done');
      expect(item.import).toEqual({ status: 'done' });
      const user = 'user:default/mock';
      expect(media.calls).toEqual([
        {
          user,
          path: 'GET /imports?bucket=resource%3Adefault%2Frecordings',
        },
        {
          user,
          path: 'POST /imports',
          body: {
            bucket: BUCKET,
            path: item.files[0].key,
            details: { title: 'Front door: motion, 1 May', tags: [] },
            relatedTo: ['resource:default/ring-doorbell-1'],
            capturedAt: first.start,
            sharing: { owner: user, access: { readers: [user] } },
          },
        },
        { user, path: 'POST /workflows/default/new/metadata', body: {} },
        { user, path: 'POST /workflows/default/new/thumbnail', body: {} },
      ]);
    });

    it('also imports what was exported before', async () => {
      const { add, media, until, untilImport } = await startWithImport();
      await add({ importAssets: false });
      const [item] = await until('done');
      expect(item).not.toHaveProperty('import');
      expect(media.calls).toEqual([]);
      expect((await add()).body.existing).toHaveLength(1);
      await untilImport('done');
      expect(media.calls).toHaveLength(4);
    });

    it('is for everyone in a public bucket', async () => {
      const { add, media, untilImport } = await startWithImport();
      media.answer.isPublic = true;
      await add();
      await untilImport('done');
      expect(media.calls[1].body.sharing).toEqual({
        owner: 'user:default/mock',
      });
    });

    it('says why it failed, and that a workflow did not start', async () => {
      const { add, media, untilImport } = await startWithImport();
      media.answer.importStatus = 403;
      await add();
      const failed = await untilImport('failed');
      expect(failed).toMatchObject({
        status: 'done',
        import: { status: 'failed', error: 'Not you' },
      });
      media.answer.importStatus = 201;
      media.answer.workflowStatus = 403;
      await add();
      expect((await untilImport('done')).import.error).toBe(
        'Make metadata did not start: Not you. Make thumbnail did not start: Not you',
      );
    });

    it('waits for an export that is tried again', async () => {
      const { add, media, server, until, untilImport } =
        await startWithImport();
      fake.answerRecordings('missing');
      await add();
      const [{ id }] = await until('failed');
      await new Promise(done => setTimeout(done, 2_500));
      expect(media.calls).toEqual([]);
      await request(server)
        .post(`${EXPORTS}/${id}/retry`)
        .set('Authorization', mockCredentials.user.header());
      await untilImport('done');
      expect(media.calls).toHaveLength(4);
    });

    it('says so if the backend that would do it is gone', async () => {
      const { add, untilImport } = await startWithImport();
      await add();
      await untilImport('done');
      await knex('ring_exports').update({
        import_status: 'waiting',
        import_until: new Date(Date.now() - 1000),
      });
      expect((await untilImport('failed')).import.error).toBe(
        'Backstage was restarted',
      );
    });
  });

  it('tries one again that failed', async () => {
    const { get, post, server, until } = await startWithExports();
    fake.answerRecordings('missing', 'missing');
    await post();
    const [item] = await until('failed');
    expect(item.error).toBe('Ring has no recording or image of this time');
    const retry = (id: string, auth = mockCredentials.user.header()) =>
      request(server).post(`${EXPORTS}/${id}/retry`).set('Authorization', auth);
    expect((await retry(item.id, READER_AUTH)).status).toBe(403);
    expect((await retry('nothing')).status).toBe(404);
    expect((await retry(item.id)).status).toBe(200);
    for (let i = 0; i < 100; i++) {
      const { items } = (await get(EXPORTS, mockCredentials.user.header()))
        .body;
      if (items.some((other: any) => other.status === 'done')) {
        break;
      }
      await new Promise(done => setTimeout(done, 20));
    }
    expect((await retry(item.id)).status).toBe(409);
  });

  it.each(['ring.recording.export', 'storage.object.write'])(
    'needs %s to export',
    async denied => {
      const { audit, get, post } = await startWithExports({ denied });
      expect((await post()).status).toBe(403);
      expect(
        (await get('/api/ring/buckets', mockCredentials.user.header())).status,
      ).toBe(403);
      expect(audit).toMatchObject([
        { eventId: 'recording-export', ok: false, error: 'NotAllowedError' },
      ]);
      expect(await knex('ring_exports')).toEqual([]);
    },
  );

  it('only exports to buckets in the catalog, and what Ring can have', async () => {
    const { events, get, post } = await startWithExports();
    const buckets = await get(
      '/api/ring/buckets',
      mockCredentials.user.header(),
    );
    expect(buckets.body).toEqual({
      items: [
        { ref: 'resource:default/nas', title: 'nas', isPublic: false },
        { ref: BUCKET, title: 'recordings', isPublic: false },
        { ref: 'resource:default/website', title: 'website', isPublic: true },
      ],
      defaultRef: BUCKET,
      defaultFolder: 'home/cameras',
    });
    for (const [body, expected] of [
      [{ bucketRef: 'resource:default/elsewhere' }, 404],
      [{ bucketRef: 'resource:default/other-nas' }, 404],
      [{ bucketRef: 'resource:default/nothing' }, 404],
      [{ bucketRef: ':::' }, 400],
      [{ folder: '../up' }, 400],
      [{ events: [] }, 400],
      [{ events: [{ ...events[0], deviceId: 'x' }] }, 404],
      [{ events: [{ ...events[0], end: events[0].start }] }, 400],
      [{ events: [{ ...events[0], start: 'x' }] }, 400],
    ] as const) {
      expect([body, (await post(body)).status]).toEqual([body, expected]);
    }
    const service = await post({}, mockCredentials.service.header());
    expect(service.status).toBe(403);
    expect(await knex('ring_exports')).toEqual([]);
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
      ['post', `/api/ring/devices/${doorbell}/live`],
      ['delete', '/api/ring/live/x'],
      ['get', '/api/ring/buckets'],
      ['get', '/api/ring/exports'],
      ['post', '/api/ring/exports'],
      ['post', '/api/ring/exports/x/retry'],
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
