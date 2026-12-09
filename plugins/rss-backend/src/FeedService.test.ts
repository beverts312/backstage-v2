import { mockServices } from '@backstage/backend-test-utils';
import { CacheService } from '@backstage/backend-plugin-api';
import { FeedService } from './FeedService';

const FEED = { id: 'news', title: 'News', url: 'https://a.test/feed' };
const XML = `<rss version="2.0"><channel>
  <item><title>B</title><link>https://a.test/b</link><pubDate>Tue, 02 Jan 2024 00:00:00 GMT</pubDate></item>
  <item><title>A</title><link>https://a.test/a</link><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item>
</channel></rss>`;

function memoryCache(): CacheService {
  const store = new Map<string, any>();
  const cache: CacheService = {
    get: async (key: string) => store.get(key),
    set: async (key: string, value: any) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
    withOptions: () => cache,
  } as unknown as CacheService;
  return cache;
}

function setup(fetchFeed = jest.fn(async () => XML)) {
  let time = Date.parse('2024-06-01T00:00:00Z');
  const service = new FeedService({
    feeds: [FEED],
    cache: memoryCache(),
    logger: mockServices.logger.mock(),
    fetchFeed,
    cacheTtlMs: 15 * 60_000,
    now: () => time,
  });
  return { service, fetchFeed, advance: (ms: number) => (time += ms) };
}

describe('FeedService', () => {
  it('lists feeds without their URLs', () => {
    expect(setup().service.listFeeds()).toEqual([
      { id: 'news', title: 'News' },
    ]);
  });

  it('throws NotFoundError for an unknown feed', async () => {
    await expect(setup().service.getItems('nope', 10)).rejects.toMatchObject({
      name: 'NotFoundError',
    });
  });

  it('fetches, applies the limit and caches while fresh', async () => {
    const { service, fetchFeed, advance } = setup();
    const first = await service.getItems('news', 1);
    expect(first.items.map(i => i.title)).toEqual(['B']);
    expect(first).toMatchObject({
      stale: false,
      feed: { id: 'news', title: 'News' },
    });

    advance(14 * 60_000);
    const second = await service.getItems('news', 10);
    expect(second.items).toHaveLength(2);
    expect(fetchFeed).toHaveBeenCalledTimes(1);
  });

  it('refreshes once the ttl has passed', async () => {
    const { service, fetchFeed, advance } = setup();
    await service.getItems('news', 10);
    advance(16 * 60_000);
    const result = await service.getItems('news', 10);
    expect(fetchFeed).toHaveBeenCalledTimes(2);
    expect(result.fetchedAt).toBe('2024-06-01T00:16:00.000Z');
  });

  it('serves stale items when a refresh fails', async () => {
    const fetchFeed = jest
      .fn()
      .mockResolvedValueOnce(XML)
      .mockRejectedValue(new Error('down'));
    const { service, advance } = setup(fetchFeed);
    await service.getItems('news', 10);
    advance(16 * 60_000);
    const result = await service.getItems('news', 10);
    expect(result.stale).toBe(true);
    expect(result.items).toHaveLength(2);
    expect(result.fetchedAt).toBe('2024-06-01T00:00:00.000Z');
  });

  it('fails with ServiceUnavailableError when there is nothing cached', async () => {
    const { service } = setup(jest.fn().mockRejectedValue(new Error('down')));
    await expect(service.getItems('news', 10)).rejects.toMatchObject({
      name: 'ServiceUnavailableError',
    });
  });

  it('does not cache a feed that fails to parse', async () => {
    const fetchFeed = jest
      .fn()
      .mockResolvedValueOnce('<html/>')
      .mockResolvedValue(XML);
    const { service } = setup(fetchFeed);
    await expect(service.getItems('news', 10)).rejects.toThrow();
    await expect(service.getItems('news', 10)).resolves.toMatchObject({
      stale: false,
    });
  });

  it('fetches once for concurrent requests', async () => {
    const { service, fetchFeed } = setup();
    await Promise.all([
      service.getItems('news', 5),
      service.getItems('news', 5),
      service.getItems('news', 5),
    ]);
    expect(fetchFeed).toHaveBeenCalledTimes(1);
  });
});
