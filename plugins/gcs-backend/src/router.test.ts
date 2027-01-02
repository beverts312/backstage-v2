import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import { mockServices } from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import {
  GcsService,
  createInMemoryGcsService,
  readGcsConfig,
} from '@beverts312/backstage-plugin-gcs-node';
import express from 'express';
import request from 'supertest';
import { createRouter } from './router';

const DATA = {
  gcs: {
    frameAncestors: ['self', 'https://app.example.com'],
    buckets: [
      { name: 'sites', http: 'authenticated', indexDocument: 'index.html' },
      { name: 'media', http: 'public', cacheControl: 'public, max-age=60' },
      { name: 'hidden', http: 'none' },
    ],
  },
};

async function setup(extra?: { key: string; contentType: string }) {
  const config = new ConfigReader(DATA);
  const gcs: GcsService = createInMemoryGcsService({ config });
  const put = (
    bucket: string,
    key: string,
    body: string,
    contentType: string,
  ) => gcs.bucket(bucket).put(key, Buffer.from(body), { contentType });
  await put('sites', 'index.html', '<h1>home</h1>', 'text/html');
  await put('sites', 'docs/index.html', '<h1>docs</h1>', 'text/html');
  await put('sites', 'logo.svg', '<svg/>', 'application/octet-stream');
  await put('media', 'a.txt', '0123456789', 'text/plain');
  if (extra) {
    await put('sites', extra.key, '<a/>', extra.contentType);
  }
  await put('media', 'empty.txt', '', 'text/plain');
  await put('hidden', 'secret.txt', 'secret', 'text/plain');
  const app = express();
  app.use(
    createRouter({
      gcs,
      config: readGcsConfig(config),
      logger: mockServices.logger.mock(),
    }),
  );
  app.use(
    MiddlewareFactory.create({
      config: mockServices.rootConfig(),
      logger: mockServices.rootLogger(),
    }).error(),
  );
  return request(app);
}

describe('createRouter', () => {
  it('serves an object with its headers', async () => {
    const agent = await setup();
    const res = await agent.get('/buckets/media/objects/a.txt');
    expect(res.status).toBe(200);
    expect(res.text).toBe('0123456789');
    expect(res.headers).toMatchObject({
      'content-type': 'text/plain; charset=utf-8',
      'content-length': '10',
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=60',
      'x-content-type-options': 'nosniff',
      'content-security-policy':
        "frame-ancestors 'self' https://app.example.com",
    });
    expect(res.headers.etag).toMatch(/^"\d+"$/);
    expect(res.headers['last-modified']).toBeDefined();
  });

  it('answers HEAD without a body', async () => {
    const agent = await setup();
    const res = await agent.head('/buckets/media/objects/a.txt');
    expect(res.status).toBe(200);
    expect(res.headers['content-length']).toBe('10');
    expect(res.text).toBeUndefined();
  });

  it('answers 304 to a matching If-None-Match', async () => {
    const agent = await setup();
    const first = await agent.get('/buckets/media/objects/a.txt');
    const res = await agent
      .get('/buckets/media/objects/a.txt')
      .set('If-None-Match', first.headers.etag);
    expect(res.status).toBe(304);
    expect(res.text).toBe('');
  });

  it('serves byte ranges', async () => {
    const agent = await setup();
    const url = '/buckets/media/objects/a.txt';
    const part = await agent.get(url).set('Range', 'bytes=2-4');
    expect(part.status).toBe(206);
    expect(part.text).toBe('234');
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    expect(part.headers['content-length']).toBe('3');

    const tail = await agent.get(url).set('Range', 'bytes=-3');
    expect(tail.text).toBe('789');

    const open = await agent.get(url).set('Range', 'bytes=7-');
    expect(open.text).toBe('789');

    const bad = await agent.get(url).set('Range', 'bytes=50-60');
    expect(bad.status).toBe(416);
    expect(bad.headers['content-range']).toBe('bytes */10');

    const multi = await agent.get(url).set('Range', 'bytes=0-1,4-5');
    expect(multi.status).toBe(200);
    expect(multi.text).toBe('0123456789');
  });

  it('ignores Range when If-Range does not match', async () => {
    const agent = await setup();
    const url = '/buckets/media/objects/a.txt';
    const { headers } = await agent.get(url);
    const match = await agent
      .get(url)
      .set('Range', 'bytes=0-1')
      .set('If-Range', headers.etag);
    expect(match.status).toBe(206);
    const stale = await agent
      .get(url)
      .set('Range', 'bytes=0-1')
      .set('If-Range', '"old"');
    expect(stale.status).toBe(200);
    expect(stale.text).toBe('0123456789');
  });

  it('serves an empty object even with a Range header', async () => {
    const agent = await setup();
    const res = await agent
      .get('/buckets/media/objects/empty.txt')
      .set('Range', 'bytes=0-1');
    expect(res.status).toBe(200);
    expect(res.text).toBe('');
  });

  it('serves the index document for folder URLs', async () => {
    const agent = await setup();
    expect((await agent.get('/buckets/sites/objects/')).text).toBe(
      '<h1>home</h1>',
    );
    expect((await agent.get('/buckets/sites/objects')).text).toBe(
      '<h1>home</h1>',
    );
    expect((await agent.get('/buckets/sites/objects/docs/')).text).toBe(
      '<h1>docs</h1>',
    );
    // No index document is configured here.
    expect((await agent.get('/buckets/media/objects/')).status).toBe(404);
  });

  it('sandboxes HTML and SVG, and finds a type from the extension', async () => {
    const agent = await setup();
    const html = await agent.get('/buckets/sites/objects/index.html');
    expect(html.headers['content-security-policy']).toBe(
      "frame-ancestors 'self' https://app.example.com; sandbox allow-scripts allow-popups allow-forms",
    );
    expect(html.headers['cache-control']).toBe('private, no-cache');
    const svg = await agent.get('/buckets/sites/objects/logo.svg');
    expect(svg.headers['content-type']).toMatch(/^image\/svg\+xml/);
    expect(svg.headers['content-security-policy']).toContain('sandbox');
  });

  it.each([
    ['feed.xml', 'application/octet-stream', 'application/xml'],
    ['feed', 'text/xml; charset=utf-8', 'text/xml'],
    ['feed', 'Application/XML', 'application/xml'],
    ['feed', 'application/rss+xml', 'application/rss+xml'],
  ])('sandboxes XML: %s stored as %s', async (key, stored, served) => {
    const agent = await setup({ key, contentType: stored });
    const res = await agent.get(`/buckets/sites/objects/${key}`);
    expect(res.headers['content-type'].toLowerCase()).toContain(served);
    expect(res.headers['content-security-policy']).toContain(
      '; sandbox allow-scripts allow-popups allow-forms',
    );
  });

  it('downloads on request', async () => {
    const agent = await setup();
    const res = await agent.get('/buckets/media/objects/a.txt?download');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="a.txt"; filename*=UTF-8''a.txt`,
    );
  });

  it('answers 404 for missing objects and for buckets it does not serve', async () => {
    const agent = await setup();
    expect((await agent.get('/buckets/media/objects/nope.txt')).status).toBe(
      404,
    );
    expect((await agent.get('/buckets/hidden/objects/secret.txt')).status).toBe(
      404,
    );
    expect((await agent.get('/buckets/other/objects/x')).status).toBe(404);
  });

  it('does not let a key leave the bucket prefix', async () => {
    const agent = await setup();
    const res = await agent.get(
      '/buckets/media/objects/%2e%2e/hidden/secret.txt',
    );
    expect([400, 404]).toContain(res.status);
    expect(res.text).not.toBe('secret');
    const encoded = await agent.get('/buckets/media/objects/a%2F..%2Fa.txt');
    expect(encoded.status).toBe(400);
  });
});
