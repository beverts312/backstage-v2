import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import request from 'supertest';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import rssPlugin from './index';

jest.setTimeout(60_000);

const XML = `<rss version="2.0"><channel>
  <item><title>Hello</title><link>https://a.test/1</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate>
    <description>&lt;p&gt;Hi&lt;/p&gt;&lt;script&gt;x()&lt;/script&gt;</description></item>
  <item><title>Second</title><link>https://a.test/2</link><pubDate>Tue, 02 Jan 2024 00:00:00 GMT</pubDate></item>
</channel></rss>`;

const AUTH = mockCredentials.user.header('user:default/alice');

describe('rss plugin', () => {
  let feedServer: Server;
  let feedUrl: string;
  let requests = 0;

  beforeAll(async () => {
    feedServer = createServer((_req, res) => {
      requests++;
      res.setHeader('content-type', 'application/rss+xml');
      res.end(XML);
    });
    await new Promise<void>(resolve =>
      feedServer.listen(0, '127.0.0.1', resolve),
    );
    feedUrl = `http://127.0.0.1:${
      (feedServer.address() as AddressInfo).port
    }/feed`;
  });

  afterAll(() => new Promise(resolve => feedServer.close(resolve)));

  async function start(rss: object) {
    const { server } = await startTestBackend({
      features: [
        rssPlugin,
        mockServices.rootConfig.factory({ data: { rss } }),
        mockServices.cache.factory(),
      ],
    });
    return server;
  }

  it('answers /health without authentication', async () => {
    const server = await start({ feeds: [] });
    await request(server).get('/api/rss/health').expect(200, { status: 'ok' });
  });

  it('requires authentication for feeds', async () => {
    const server = await start({ feeds: [] });
    await request(server)
      .get('/api/rss/feeds')
      .set('Authorization', mockCredentials.none.header())
      .expect(401);
  });

  it('lists feeds without exposing their URLs', async () => {
    const server = await start({
      feeds: [{ id: 'news', title: 'News', url: feedUrl }],
    });
    const res = await request(server)
      .get('/api/rss/feeds')
      .set('Authorization', AUTH)
      .expect(200);
    expect(res.body).toEqual({ items: [{ id: 'news', title: 'News' }] });
  });

  it('returns sanitized items newest first, and caches', async () => {
    const server = await start({
      allowPrivateNetworks: true,
      feeds: [{ id: 'news', title: 'News', url: feedUrl }],
    });
    requests = 0;

    const res = await request(server)
      .get('/api/rss/feeds/news/items?limit=1')
      .set('Authorization', AUTH)
      .expect(200);
    expect(res.body).toMatchObject({
      feed: { id: 'news', title: 'News' },
      stale: false,
      items: [{ title: 'Second', link: 'https://a.test/2' }],
    });

    const all = await request(server)
      .get('/api/rss/feeds/news/items')
      .set('Authorization', AUTH)
      .expect(200);
    expect(all.body.items.map((i: { title: string }) => i.title)).toEqual([
      'Second',
      'Hello',
    ]);
    expect(all.body.items[1].summary).toBe('<p>Hi</p>');
    expect(requests).toBe(1);
  });

  it('returns 404 for an unknown feed', async () => {
    const server = await start({ feeds: [] });
    const res = await request(server)
      .get('/api/rss/feeds/nope/items')
      .set('Authorization', AUTH)
      .expect(404);
    expect(res.body.error.name).toBe('NotFoundError');
  });

  it.each(['0', '51', 'abc'])('rejects limit=%s', async limit => {
    const server = await start({
      feeds: [{ id: 'news', title: 'News', url: feedUrl }],
    });
    await request(server)
      .get(`/api/rss/feeds/news/items?limit=${limit}`)
      .set('Authorization', AUTH)
      .expect(400);
  });

  it('returns 503 when a feed cannot be fetched and is not cached', async () => {
    // allowPrivateNetworks is off, so the loopback feed is refused.
    const server = await start({
      feeds: [{ id: 'news', title: 'News', url: feedUrl }],
    });
    const res = await request(server)
      .get('/api/rss/feeds/news/items')
      .set('Authorization', AUTH)
      .expect(503);
    expect(res.body.error.message).not.toContain(feedUrl);
  });
});
