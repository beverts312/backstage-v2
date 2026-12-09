import { RssClient } from './RssClient';

function clientFor(fetch: (url: string) => Promise<Response>) {
  return new RssClient({
    discoveryApi: { getBaseUrl: async () => 'http://backend/api/rss' },
    fetchApi: { fetch: fetch as any },
  });
}

/** The URL of the first request made through a jest.fn(async url => ...). */
const urlOf = (fetch: jest.Mock) => String(fetch.mock.calls[0][0]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('RssClient', () => {
  it('lists feeds', async () => {
    const fetch = jest.fn(async (_url: string) =>
      json({ items: [{ id: 'a', title: 'A' }] }),
    );
    await expect(clientFor(fetch).listFeeds()).resolves.toEqual([
      { id: 'a', title: 'A' },
    ]);
    expect(new URL(urlOf(fetch)).pathname).toBe('/api/rss/feeds');
  });

  it('sends the feed id in the path and the limit as a query parameter', async () => {
    const fetch = jest.fn(async (_url: string) =>
      json({
        feed: { id: 'a b', title: 'A' },
        items: [],
        fetchedAt: 'x',
        stale: false,
      }),
    );
    await clientFor(fetch).listFeedItems('a b', { limit: 3 });
    const url = new URL(urlOf(fetch));
    expect(url.pathname).toBe('/api/rss/feeds/a%20b/items');
    expect(url.searchParams.get('limit')).toBe('3');
  });

  it('throws a ResponseError for an error response', async () => {
    const fetch = jest.fn(async (_url: string) =>
      json(
        {
          error: { name: 'NotFoundError', message: 'No feed' },
          request: { method: 'GET', url: '/feeds/x/items' },
          response: { statusCode: 404 },
        },
        404,
      ),
    );
    await expect(clientFor(fetch).listFeedItems('x')).rejects.toMatchObject({
      name: 'ResponseError',
    });
  });
});
