import {
  BackstageCredentials,
  createServiceFactory,
} from '@backstage/backend-plugin-api';
import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { createInMemoryGcsService } from '@beverts312/backstage-plugin-gcs-node';
import {
  MediaStore,
  createMediaStoresService,
  mediaStoresServiceRef,
} from '@beverts312/backstage-plugin-media-node';
import { createInMemoryS3Service } from '@beverts312/backstage-plugin-s3-node';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { get as httpGet } from 'http';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import request from 'supertest';
import mediaPlugin from './index';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>';
/** Shows up in paths and buckets, and may only be in a redirect. */
const KEY = 'keepthis';

const files = {
  video: { role: 'proxy', mimeType: 'video/mp4', path: `${KEY}/ü clip.mp4` },
  thumbnail: {
    role: 'thumbnail',
    mimeType: 'image/jpeg',
    path: `${KEY}/thumb.jpg`,
  },
  svg: { role: 'original', mimeType: 'image/svg+xml', path: `${KEY}/a.svg` },
  html: {
    role: 'other',
    label: 'notes',
    mimeType: 'text/html',
    path: `${KEY}/notes.html`,
  },
  captions: { role: 'captions', mimeType: 'text/vtt', path: `${KEY}/en.vtt` },
  missing: { role: 'original', mimeType: 'video/mp4', path: `${KEY}/no.mp4` },
};
type FileName = keyof typeof files;
const names = Object.keys(files) as FileName[];
const contents: Record<string, string> = {
  video: '0123456789',
  thumbnail: 'jpeg',
  svg: SVG,
  html: '<script>alert(1)</script>',
  captions: 'WEBVTT',
};

const asset = (name: string, store: string): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default' },
  spec: {
    type: 'video',
    owner: 'studio',
    files: names.map(file => ({ store, ...files[file] })),
  },
});

let root: string;
let stop: (() => Promise<void>) | undefined;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), `media-${KEY}-`));
});
afterEach(async () => {
  await stop?.();
  stop = undefined;
  rmSync(root, { recursive: true, force: true });
});

async function start(options: { media?: object } = {}) {
  const data = {
    s3: { buckets: [{ name: `bucket-${KEY}` }] },
    gcs: { buckets: [{ name: `bucket-${KEY}` }] },
    media: {
      stores: [
        { name: 'nas', type: 'file', root },
        { name: 'archive', type: 's3', bucket: `bucket-${KEY}` },
        { name: 'cloud', type: 'gcs', bucket: `bucket-${KEY}` },
      ],
      ...options.media,
    },
  };
  const config = new ConfigReader(data);
  const stores = createMediaStoresService({
    config,
    s3: createInMemoryS3Service({ config }),
    gcs: createInMemoryGcsService({ config }),
  });
  writeFileSync(join(root, '.keep'), '');
  for (const name of await stores.listStores()) {
    for (const [file, body] of Object.entries(contents)) {
      const { path } = files[file as FileName];
      await (
        await stores.store(name)
      ).put(path, Buffer.from(body), { contentType: 'x/y' });
    }
  }
  const catalog = catalogServiceMock({
    entities: [
      asset('on-nas', 'nas'),
      asset('in-s3', 'archive'),
      asset('in-gcs', 'cloud'),
      asset('lost', 'not-configured'),
      {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'service', namespace: 'default' },
        spec: {},
      },
    ],
  });
  const getEntityByRef = jest.fn(
    (ref: string, opts: { credentials: BackstageCredentials }) =>
      catalog.getEntityByRef(ref, opts),
  );
  const logger = mockServices.logger.mock();
  const backend = await startTestBackend({
    features: [
      mediaPlugin,
      mockServices.rootConfig.factory({ data }),
      mockServices.httpAuth.factory({
        defaultCredentials: mockCredentials.none(),
      }),
      logger.factory,
      catalogServiceMock.mock({
        getEntityByRef: getEntityByRef as CatalogService['getEntityByRef'],
      }).factory,
      createServiceFactory({
        service: mediaStoresServiceRef,
        deps: {},
        factory: () => stores,
      }),
    ],
  });
  const { server } = backend;
  stop = () => backend.stop();
  const url = (name: string, file: FileName | string) =>
    `/api/media/assets/default/${name}/files/${
      names.includes(file as FileName) ? names.indexOf(file as FileName) : file
    }`;
  const send = (method: 'get' | 'head', name: string, file: string) =>
    request(server)
      [method](url(name, file))
      .redirects(0)
      .buffer(true)
      .set('Authorization', mockCredentials.user.header());
  return {
    server,
    stores,
    getEntityByRef,
    url,
    get: (name: string, file: string) => send('get', name, file),
    head: (name: string, file: string) => send('head', name, file),
    logs: () =>
      JSON.stringify(
        (['debug', 'info', 'warn', 'error'] as const).map(
          level => logger[level].mock.calls,
        ),
      ),
  };
}

it('has an OpenAPI spec for the catalog', async () => {
  const { server } = await start();
  const res = await request(server)
    .get('/api/media/openapi.json')
    .set('Authorization', mockCredentials.service.header());
  expect(res.status).toBe(200);
  expect(res.body.info.title).toBe('media');
});

describe('who may load a file', () => {
  it('is a signed-in user, by token or cookie, and as themselves', async () => {
    const { server, url, getEntityByRef } = await start();
    const get = () => request(server).get(url('on-nas', 'video'));
    expect((await get()).status).toBe(401);
    expect(
      (await get().set('Authorization', mockCredentials.service.header()))
        .status,
    ).toBe(403);
    expect(getEntityByRef).not.toHaveBeenCalled();

    const user = 'user:default/jane';
    const byToken = await get().set(
      'Authorization',
      mockCredentials.user.header(user),
    );
    const byCookie = await get().set(
      'Cookie',
      mockCredentials.limitedUser.cookie(user),
    );
    for (const res of [byToken, byCookie]) {
      expect(res.status).toBe(200);
    }
    expect(getEntityByRef).toHaveBeenCalledTimes(2);
    for (const [ref, { credentials }] of getEntityByRef.mock.calls) {
      expect(ref).toBe('mediaasset:default/on-nas');
      expect(credentials.principal).toMatchObject({
        type: 'user',
        userEntityRef: user,
      });
    }
  });

  it('is told the same about whatever is not an asset for them', async () => {
    const { get } = await start();
    const answers = await Promise.all(
      ['hidden', 'service', 'a%2Fb', '..%2F..', '%20', 'x'.repeat(300)].map(
        name => get(name, 'video'),
      ),
    );
    for (const { status, body } of answers) {
      expect(status).toBe(404);
      expect(body.error).toEqual({
        name: 'NotFoundError',
        message: 'Media asset not found',
      });
    }
  });

  it.each(['6', '-1', '1.5', '01x', 'length', '99999999999'])(
    'gets a 404 for file %s',
    async index => {
      const { get } = await start();
      const res = await get('on-nas', index);
      expect([res.status, res.body.error.message]).toEqual([
        404,
        'File not found',
      ]);
    },
  );
});

describe('a file in a bucket', () => {
  it.each(['in-s3', 'in-gcs'])('is a redirect for %s', async name => {
    const { get } = await start({
      media: { signedUrls: { ttl: { minutes: 10 } } },
    });
    const res = await get(name, 'video');
    expect(res.status).toBe(302);
    expect(res.text).toBe('');
    expect(res.headers).toMatchObject({
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    });
    const url = new URL(res.headers.location);
    expect(decodeURIComponent(url.pathname)).toBe(
      `/bucket-${KEY}/${KEY}/ü clip.mp4`,
    );
    const params = [...url.searchParams.values()];
    expect(params).toEqual(['600', 'video/mp4']);
  });

  it('can be downloaded under its own name', async () => {
    const { get } = await start();
    const res = await get('in-s3', 'video').query('download');
    const url = new URL(res.headers.location);
    expect(url.searchParams.get('response-content-disposition')).toMatch(
      /^attachment; .*%C3%BC%20clip\.mp4$/,
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
  });

  it.each(['in-s3', 'in-gcs'])(
    'is streamed for %s if it is small, or could run scripts',
    async name => {
      const { get } = await start();
      for (const file of ['thumbnail', 'captions', 'svg'] as const) {
        const res = await get(name, file);
        expect(res.status).toBe(200);
        expect((res.text ?? res.body).toString()).toBe(contents[file]);
        expect(res.headers['content-type']).toContain(files[file].mimeType);
      }
    },
  );

  it('downloads what is not media', async () => {
    const { get } = await start();
    const { headers } = await get('in-s3', 'html');
    expect(
      new URL(headers.location).searchParams.get(
        'response-content-disposition',
      ),
    ).toMatch(/^attachment; filename="notes.html"/);
  });

  it('answers HEAD itself, as the signed URL is only for GET', async () => {
    const { head } = await start();
    const res = await head('in-s3', 'video');
    expect(res.status).toBe(200);
    expect(res.headers['content-length']).toBe('10');
    expect(res.headers.location).toBeUndefined();
    expect((await head('in-s3', 'missing')).status).toBe(404);
  });
});

describe('a file in a folder', () => {
  it('is streamed with its headers', async () => {
    const { get } = await start();
    const res = await get('on-nas', 'video');
    expect(res.status).toBe(200);
    expect(res.body.toString()).toBe('0123456789');
    expect(res.headers).toMatchObject({
      'content-type': 'video/mp4',
      'content-length': '10',
      'accept-ranges': 'bytes',
      'cache-control': 'private, no-cache, no-transform',
      'x-content-type-options': 'nosniff',
      etag: expect.stringMatching(/^"[^"]+"$/),
      'last-modified': expect.any(String),
    });
    expect(res.headers['content-disposition']).toBeUndefined();
    const download = await get('on-nas', 'video').query('download');
    expect(download.headers['content-disposition']).toBe(
      `attachment; filename="_ clip.mp4"; filename*=UTF-8''%C3%BC%20clip.mp4`,
    );
  });

  it('is not sent again if it has not changed', async () => {
    const { get, stores } = await start();
    const { headers } = await get('on-nas', 'thumbnail');
    const again = () =>
      get('on-nas', 'thumbnail').set('If-None-Match', headers.etag);
    const res = await again();
    expect(res.status).toBe(304);
    expect(res.headers['cache-control']).toContain('no-cache');
    await (
      await stores.store('nas')
    ).put(files.thumbnail.path, Buffer.from('new one'), {
      contentType: 'image/jpeg',
    });
    expect((await again()).status).toBe(200);
  });

  it.each([
    ['bytes=2-4', 206, '234', 'bytes 2-4/10'],
    ['bytes=7-', 206, '789', 'bytes 7-9/10'],
    ['bytes=-2', 206, '89', 'bytes 8-9/10'],
    ['bytes=0-99', 206, '0123456789', 'bytes 0-9/10'],
    ['bytes=10-', 416, '', 'bytes */10'],
    ['bytes=0-1,8-9', 200, '0123456789', undefined],
    ['nonsense', 200, '0123456789', undefined],
  ])('answers the range %s with %s', async (range, status, body, header) => {
    const { get } = await start();
    const res = await get('on-nas', 'video').set('Range', range);
    expect(res.status).toBe(status);
    expect(Buffer.from(res.body.length ? res.body : '').toString()).toBe(body);
    expect(res.headers['content-range']).toBe(header);
    expect(res.headers['content-length'] ?? '0').toBe(String(body.length));
  });

  it('sends the whole file if it changed since the last range', async () => {
    const { get } = await start();
    const { headers } = await get('on-nas', 'video');
    const range = async (ifRange: string) =>
      (
        await get('on-nas', 'video')
          .set('Range', 'bytes=0-1')
          .set('If-Range', ifRange)
      ).status;
    expect(await range(headers.etag)).toBe(206);
    expect(await range(headers['last-modified'])).toBe(206);
    expect(await range('"old"')).toBe(200);
    expect(await range('Mon, 01 Jan 2001 00:00:00 GMT')).toBe(200);
  });

  it('cannot run scripts', async () => {
    const { get } = await start();
    for (const file of ['svg', 'html'] as const) {
      const { headers } = await get('on-nas', file);
      expect(headers['x-content-type-options']).toBe('nosniff');
      const policy = headers['content-security-policy'];
      expect(policy).toContain("default-src 'none'");
      expect(policy).toMatch(/; sandbox$/);
      expect(policy).not.toContain('allow-');
    }
    const { headers } = await get('on-nas', 'html');
    expect(headers['content-disposition']).toMatch(/^attachment/);
  });
});

describe('when it goes wrong', () => {
  it('says nothing about where the file is', async () => {
    const { get, head, logs, stores } = await start();
    const s3 = await stores.store('archive');
    const nas = await stores.store('nas');
    const fail = async () => {
      throw Object.assign(new Error(`AccessDenied for ${KEY}`), {
        name: 'AccessDenied',
      });
    };
    const answers = [
      await get('on-nas', 'missing'),
      await get('lost', 'video'),
      await head('in-s3', 'missing'),
    ];
    expect(answers.map(a => a.status)).toEqual([404, 404, 404]);
    // Between looking and reading, it goes away.
    const realHead = nas.head.bind(nas);
    jest
      .spyOn(nas, 'head')
      .mockImplementation(async path =>
        path === files.missing.path
          ? { path, size: 1, etag: 'x', updated: new Date() }
          : realHead(path),
      );
    const gone = await get('on-nas', 'missing');
    expect(gone.status).toBe(404);
    expect(gone.headers.etag).not.toBe('"x"');
    expect(gone.headers['last-modified']).toBeUndefined();

    jest
      .spyOn(s3 as Required<MediaStore>, 'signedReadUrl')
      .mockImplementation(fail);
    jest.spyOn(s3, 'head').mockImplementation(fail);
    jest.spyOn(nas, 'read').mockImplementation(fail);
    const failures = [
      await get('in-s3', 'video'),
      await get('in-s3', 'thumbnail'),
      await get('on-nas', 'video'),
    ];
    jest.restoreAllMocks();
    rmSync(root, { recursive: true });
    failures.push(await get('on-nas', 'video'));
    for (const { status, body } of failures) {
      expect(status).toBe(503);
      expect(body.error.message).toBe('The file cannot be read right now');
    }
    for (const res of [...answers, gone, ...failures]) {
      expect(res.text ?? '').not.toContain(KEY);
      expect(JSON.stringify(res.headers)).not.toContain(KEY);
    }
    await get('in-s3', 'video');
    expect(logs()).toContain(
      'Failed to read file 0 of mediaasset:default/in-s3 in store archive: AccessDenied',
    );
    expect(logs()).not.toContain(KEY);
    expect(logs()).not.toContain('s3.invalid');
  });

  it.each([['during'], ['before']])(
    'stops reading if the request is cancelled %s the read',
    async when => {
      const { server, stores, url } = await start();
      let sent = 0;
      const body = new Readable({
        read() {
          sent += 65536;
          this.push(Buffer.alloc(65536));
        },
      });
      const nas = await stores.store('nas');
      jest.spyOn(nas, 'head').mockResolvedValue({
        path: 'x',
        size: 1e12,
        etag: 'x',
        updated: new Date(),
      });
      let abort = () => {};
      jest.spyOn(nas, 'read').mockImplementation(async () => {
        if (when === 'before') {
          abort();
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        return body;
      });
      const closed = new Promise<void>(resolve => {
        body.on('close', resolve);
      });
      const req = httpGet({
        port: (server.address() as AddressInfo).port,
        path: url('on-nas', 'video'),
        headers: { authorization: mockCredentials.user.header() },
      });
      req.on('error', () => {});
      abort = () => req.destroy();
      req.on('response', res => {
        res.once('data', abort);
      });
      await closed;
      expect(sent).toBeLessThan(1e9);
      jest.restoreAllMocks();
    },
  );

  it('cuts the connection if the read fails halfway', async () => {
    const { get, stores, logs } = await start();
    jest.spyOn(await stores.store('nas'), 'read').mockResolvedValue(
      Readable.from(
        (async function* chunks() {
          yield Buffer.from('01234');
          throw new Error(`EIO ${KEY}`);
        })(),
      ),
    );
    await expect(get('on-nas', 'video')).rejects.toThrow(/aborted|hang up/);
    expect(logs()).toContain('Stopped while reading file 0');
    expect(logs()).not.toContain(KEY);
    jest.restoreAllMocks();
  });
});

describe('media.signedUrls.ttl', () => {
  it.each([{ days: 8 }, { seconds: 0 }, 'soon'])(
    'stops the backend if it is %j',
    async ttl => {
      await expect(start({ media: { signedUrls: { ttl } } })).rejects.toThrow(
        /media.signedUrls.ttl/,
      );
    },
  );
});
