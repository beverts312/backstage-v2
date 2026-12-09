import { CacheService, LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError, ServiceUnavailableError } from '@backstage/errors';
import { JsonValue } from '@backstage/types';
import { MAX_ITEMS } from '@beverts312/backstage-plugin-rss-common';
import { FeedConfig } from './config';
import { FeedFetcher } from './fetchFeed';
import { ParsedItem, parseFeed } from './parseFeed';

/** How long a parsed feed is kept to fall back on when a refresh fails. */
const STALE_RETENTION_MS = 24 * 60 * 60 * 1000;

type CachedFeed = { items: ParsedItem[]; fetchedAt: string };

export interface FeedItemsResult {
  feed: { id: string; title: string };
  items: ParsedItem[];
  fetchedAt: string;
  stale: boolean;
}

export interface FeedServiceOptions {
  feeds: FeedConfig[];
  cache: CacheService;
  logger: LoggerService;
  fetchFeed: FeedFetcher;
  cacheTtlMs: number;
  /** For tests. */
  now?: () => number;
}

/**
 * Serves the items of the configured feeds. A feed is cached for
 * `cacheTtlMs`. When a refresh fails, the last cached items are served as
 * stale for up to 24 hours.
 */
export class FeedService {
  readonly #feeds: Map<string, FeedConfig>;
  readonly #inFlight = new Map<string, Promise<CachedFeed>>();
  readonly #options: FeedServiceOptions;

  constructor(options: FeedServiceOptions) {
    this.#options = options;
    this.#feeds = new Map(options.feeds.map(feed => [feed.id, feed]));
  }

  listFeeds(): Array<{ id: string; title: string }> {
    return [...this.#feeds.values()].map(({ id, title }) => ({ id, title }));
  }

  async getItems(feedId: string, limit: number): Promise<FeedItemsResult> {
    const feed = this.#feeds.get(feedId);
    if (!feed) {
      throw new NotFoundError(`No feed with id "${feedId}"`);
    }
    const { cache, logger, now = Date.now } = this.#options;
    const key = `rss:feed:${feed.id}`;

    const cached = await cache.get<JsonValue>(key);
    const previous = isCachedFeed(cached) ? cached : undefined;
    if (
      previous &&
      now() - Date.parse(previous.fetchedAt) < this.#options.cacheTtlMs
    ) {
      return this.#result(feed, previous, limit, false);
    }

    try {
      const fresh = await this.#refresh(feed, key);
      return this.#result(feed, fresh, limit, false);
    } catch (error) {
      logger.warn(`Failed to fetch feed "${feed.id}"`, error as Error);
      if (previous) {
        return this.#result(feed, previous, limit, true);
      }
      throw new ServiceUnavailableError(`Could not fetch feed "${feed.id}"`);
    }
  }

  #result(
    feed: FeedConfig,
    cached: CachedFeed,
    limit: number,
    stale: boolean,
  ): FeedItemsResult {
    return {
      feed: { id: feed.id, title: feed.title },
      items: cached.items.slice(0, Math.min(limit, MAX_ITEMS)),
      fetchedAt: cached.fetchedAt,
      stale,
    };
  }

  /** Fetches a feed once, however many requests are waiting for it. */
  #refresh(feed: FeedConfig, key: string): Promise<CachedFeed> {
    const running = this.#inFlight.get(feed.id);
    if (running) {
      return running;
    }
    const { cache, fetchFeed, now = Date.now } = this.#options;
    const promise = (async () => {
      const items = parseFeed(await fetchFeed(feed.url));
      const fresh: CachedFeed = {
        items,
        fetchedAt: new Date(now()).toISOString(),
      };
      await cache.set(key, fresh, { ttl: STALE_RETENTION_MS });
      return fresh;
    })().finally(() => this.#inFlight.delete(feed.id));
    this.#inFlight.set(feed.id, promise);
    return promise;
  }
}

function isCachedFeed(value: JsonValue | undefined): value is CachedFeed {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Array.isArray(value.items) &&
    typeof value.fetchedAt === 'string'
  );
}
