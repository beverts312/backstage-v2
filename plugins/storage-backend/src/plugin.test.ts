import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import {
  createInMemoryStorageService,
  StorageService,
  storageServiceRef,
} from '@beverts312/backstage-plugin-storage-node';
import request from 'supertest';
import storagePlugin from './index';

const resource = (name: string, spec: object) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: { owner: 'me', ...spec },
});
const entities = [
  resource('account', {
    type: 'account',
    vendor: 'aws',
    accountId: '123456789012',
  }),
  resource('s3', {
    type: 'bucket',
    vendor: 'aws',
    externalId: 'arn:aws:s3:::acme-files',
    account: 'account',
    region: 'eu-west-1',
  }),
  resource('gcs', {
    type: 'bucket',
    vendor: 'google',
    externalId: 'acme-files',
    account: 'project',
  }),
  resource('project', {
    type: 'account',
    vendor: 'google',
    accountId: 'my-project',
  }),
  resource('no-account', {
    type: 'bucket',
    vendor: 'aws',
    externalId: 'arn:aws:s3:::acme-files',
  }),
  resource('r2', { type: 'bucket', vendor: 'cloudflare', externalId: 'x' }),
];
const s3Target = {
  vendor: 'aws',
  bucket: 'acme-files',
  accountId: '123456789012',
  region: 'eu-west-1',
} as const;

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

async function start(
  options: { allowed?: string[]; storage?: StorageService } = {},
) {
  const {
    allowed = ['read', 'write', 'delete'],
    storage = createInMemoryStorageService({ maxUploadBytes: 20 }),
  } = options;
  const connect = jest.spyOn(storage, 'connect');
  const getUsage = jest.spyOn(storage, 'getUsage');
  const permissions = mockServices.permissions.mock({
    authorize: async requests =>
      requests.map(({ permission }) => ({
        result: allowed.includes(
          permission.name.replace(/^storage\.(object\.)?/, ''),
        )
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
      })),
  });
  const backend = await startTestBackend({
    features: [
      storagePlugin,
      permissions.factory,
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      catalogServiceMock.factory({ entities }),
      createServiceFactory({
        service: storageServiceRef,
        deps: {},
        factory: () => storage,
      }),
    ],
  });
  stop = () => backend.stop();
  const app = request(backend.server);
  const send = (
    method: 'get' | 'head' | 'put' | 'delete',
    path: string,
    query: object = {},
  ) =>
    app[method](`/api/storage/${path}`)
      .query(query)
      .set('Authorization', mockCredentials.user.header());
  return { app, connect, getUsage, send, storage };
}

const ROUTES = [
  ['get', 'buckets/default/s3/objects', 'read'],
  ['get', 'download/default/s3', 'read'],
  ['put', 'buckets/default/s3/objects', 'write'],
  ['delete', 'buckets/default/s3/objects', 'delete'],
] as const;

describe('who may use a bucket', () => {
  it.each(ROUTES)('needs a user for %s %s', async (method, path) => {
    const { app, connect } = await start();
    const url = `/api/storage/${path}?key=a`;
    expect((await app[method](url)).status).toBe(401);
    const asService = await app[method](url).set(
      'Authorization',
      mockCredentials.service.header(),
    );
    expect(asService.status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });

  it.each(ROUTES)('needs permission for %s %s', async (method, path, name) => {
    const { connect, send } = await start({
      allowed: ['read', 'write', 'delete'].filter(p => p !== name),
    });
    const res = await send(method, path, { key: 'a' });
    expect(res.status).toBe(403);
    // Whether or not there is such a bucket.
    const missing = await send(method, path.replace('s3', 'nope'), {
      key: 'a',
    });
    expect(missing.body.error).toEqual(res.body.error);
    expect(connect).not.toHaveBeenCalled();
  });

  it('takes the cookie for downloads only', async () => {
    const { app, storage } = await start();
    const bucket = await storage.connect(s3Target);
    await bucket.put('a', Buffer.from('x'), { contentType: 'text/plain' });
    const statuses = [];
    for (const [method, path] of ROUTES) {
      const res = await app[method](`/api/storage/${path}?key=a`).set(
        'Cookie',
        mockCredentials.limitedUser.cookie(),
      );
      statuses.push(res.status);
    }
    expect(statuses).toEqual([401, 200, 401, 401]);
    expect(await bucket.head('a')).toBeDefined();
  });
});

describe.each(['s3', 'gcs'])('a bucket on %s', name => {
  const path = `buckets/default/${name}/objects`;

  it('can be filled, listed, read and emptied', async () => {
    const { send } = await start();
    const put = (key: string, body: string, query = {}) =>
      send('put', path, { key, ...query })
        .set('Content-Type', 'text/plain')
        .send(body);
    expect((await put('top.txt', 'top')).status).toBe(204);
    expect((await put('docs/ü "1".txt', 'hello')).status).toBe(204);
    expect((await put('empty', '')).status).toBe(204);

    const top = await send('get', path);
    expect(top.body).toEqual({
      folders: ['docs/'],
      objects: [
        { key: 'empty', size: 0, updated: expect.any(String) },
        { key: 'top.txt', size: 3, updated: expect.any(String) },
      ],
      maxUploadBytes: 20,
    });
    const docs = await send('get', path, { prefix: 'docs/' });
    expect(docs.body.objects.map((o: any) => o.key)).toEqual([
      'docs/ü "1".txt',
    ]);

    const file = await send('get', `download/default/${name}`, {
      key: 'docs/ü "1".txt',
    });
    expect([file.status, file.text]).toEqual([200, 'hello']);
    expect(file.headers).toMatchObject({
      'content-disposition': `attachment; filename="_ _1_.txt"; filename*=UTF-8''%C3%BC%20%221%22.txt`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'no-store',
    });

    expect((await send('delete', path, { key: 'top.txt' })).status).toBe(204);
    const missing = await send('get', `download/default/${name}`, {
      key: 'top.txt',
    });
    expect(missing.status).toBe(404);
  });

  it('only replaces an object when asked to', async () => {
    const { send } = await start();
    const put = (body: string, query = {}) =>
      send('put', path, { key: 'a', ...query })
        .set('Content-Type', 'text/plain')
        .send(body);
    const read = async () =>
      (await send('get', `download/default/${name}`, { key: 'a' })).text;
    await put('one');
    const refused = await put('two');
    expect(refused.status).toBe(409);
    expect(await read()).toBe('one');
    expect((await put('two', { overwrite: 'true' })).status).toBe(204);
    expect(await read()).toBe('two');
  });

  it('refuses a file over the limit, also if it does not say its size', async () => {
    const { send } = await start();
    const res = await send('put', path, { key: 'a' }).send('x'.repeat(21));
    expect([res.status, res.body.error.message]).toEqual([
      413,
      'The file is too large. The limit is 20 bytes',
    ]);
    const chunked = send('put', path, { key: 'a' });
    chunked.write('x'.repeat(15));
    chunked.write('x'.repeat(15));
    expect((await chunked).status).toBe(413);
    const missing = await send('get', `download/default/${name}`, { key: 'a' });
    expect(missing.status).toBe(404);
  });
});

it('gives pages', async () => {
  const { send, storage } = await start();
  const bucket = await storage.connect(s3Target);
  for (let i = 0; i < 201; i++) {
    await bucket.put(`${i}`, Buffer.from(''), { contentType: 'a/b' });
  }
  const first = await send('get', 'buckets/default/s3/objects');
  expect(first.body.objects).toHaveLength(200);
  const second = await send('get', 'buckets/default/s3/objects', {
    pageToken: first.body.nextPageToken,
  });
  expect(second.body.objects).toHaveLength(1);
  expect(second.body.nextPageToken).toBeUndefined();
});

it('connects to the bucket in the account of its entity', async () => {
  const { connect, send } = await start();
  await send('get', 'buckets/default/s3/objects');
  await send('get', 'buckets/default/gcs/objects');
  expect(connect.mock.calls).toEqual([
    [s3Target],
    [{ vendor: 'google', bucket: 'acme-files' }],
  ]);
  const res = await send('get', 'buckets/default/no-account/objects');
  expect(res.status).toBe(400);
  expect(res.body.error.message).toMatch('needs an account');
});

it.each(['r2', 'account', 'nope', 'a%2Fb'])(
  'has no bucket for %s',
  async name => {
    const { send } = await start();
    const res = await send('get', `buckets/default/${name}/objects`);
    expect(res.status).toBe(404);
  },
);

it.each([
  ['get', 'buckets/default/s3/objects', { prefix: 'a' }],
  ['get', 'buckets/default/s3/objects', { prefix: '../' }],
  ['get', 'download/default/s3', {}],
  ['get', 'download/default/s3', { key: '/a' }],
  ['put', 'buckets/default/s3/objects', { key: 'a/../b' }],
  ['delete', 'buckets/default/s3/objects', { key: 'a//b' }],
  ['delete', 'buckets/default/s3/objects', { key: ['a', 'b'] }],
] as const)('refuses %s %s with %j', async (method, path, query) => {
  const { connect, send } = await start();
  expect((await send(method, path, query)).status).toBe(400);
  expect(connect).not.toHaveBeenCalled();
});

it.each([
  [{ name: 'AccessDenied' }, 503, 'has no access'],
  [{ name: 'Error', code: 403 }, 503, 'has no access'],
  [{ name: 'CredentialsProviderError' }, 503, 'has no access'],
  [{ name: 'NoSuchBucket' }, 404, 'does not exist'],
  [{ name: 'TimeoutError' }, 503, 'right now'],
])('says what is wrong for %j, without details', async (e, status, text) => {
  const storage: StorageService = {
    ...createInMemoryStorageService(),
    connect: async () => {
      throw Object.assign(new Error('arn:aws:iam::1:role/secret'), e);
    },
  };
  const { send } = await start({ storage });
  const res = await send('get', 'buckets/default/s3/objects');
  expect(res.status).toBe(status);
  expect(res.body.error.message).toMatch(text);
  expect(JSON.stringify(res.body)).not.toMatch('role/secret');
});

describe('the size of a bucket', () => {
  const path = 'buckets/default/s3/usage';
  const usage = {
    reportedAt: '2026-12-01T00:00:00.000Z',
    bytes: 5,
    classes: [{ storageClass: 'STANDARD', bytes: 5, monthlyCost: 1 }],
    monthlyCost: 1,
  };
  const withUsage = () =>
    createInMemoryStorageService({ usage: { 'aws/acme-files': usage } });

  it('needs a user with its own permission, and no other', async () => {
    const { app, getUsage, send } = await start();
    expect((await app.get(`/api/storage/${path}`)).status).toBe(401);
    expect((await send('get', path)).status).toBe(403);
    expect(getUsage).not.toHaveBeenCalled();
    await stop?.();

    const other = await start({
      allowed: ['usage.read'],
      storage: withUsage(),
    });
    const res = await other.send('get', path);
    expect([res.status, res.body]).toEqual([200, usage]);
    const objects = await other.send('get', 'buckets/default/s3/objects');
    expect(objects.status).toBe(403);
  });

  it('is asked for once, in the account of the entity', async () => {
    const { getUsage, send } = await start({
      allowed: ['usage.read'],
      storage: withUsage(),
    });
    await send('get', path);
    expect((await send('get', path)).body).toEqual(usage);
    const gcs = await send('get', 'buckets/default/gcs/usage');
    expect(gcs.body).toEqual({ bytes: 0, classes: [] });
    expect(getUsage.mock.calls).toEqual([
      [s3Target],
      [{ vendor: 'google', bucket: 'acme-files', accountId: 'my-project' }],
    ]);
  });

  it('says what is wrong, without details', async () => {
    const storage = withUsage();
    storage.getUsage = async () => {
      throw Object.assign(new Error('role/secret'), { name: 'AccessDenied' });
    };
    const { send } = await start({ allowed: ['usage.read'], storage });
    const res = await send('get', path);
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch('has no access');
    const missing = await send('get', 'buckets/default/no-account/usage');
    expect(missing.status).toBe(400);
    expect((await send('get', 'buckets/default/r2/usage')).status).toBe(404);
  });
});
