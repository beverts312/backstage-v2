import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

export interface FeedConfig {
  id: string;
  title: string;
  url: string;
}

export interface RssConfig {
  feeds: FeedConfig[];
  cacheTtlMs: number;
  allowPrivateNetworks: boolean;
}

const DEFAULT_CACHE_TTL_MINUTES = 15;

/**
 * Reads and validates the `rss` config. Throws an InputError naming the
 * problem, so a bad config fails when the backend starts.
 */
export function readRssConfig(config: Config): RssConfig {
  const feeds = (config.getOptionalConfigArray('rss.feeds') ?? []).map(
    (feed, index): FeedConfig => {
      const where = `rss.feeds[${index}]`;
      const id = feed.getString('id');
      const url = feed.getString('url');
      let protocol: string;
      try {
        protocol = new URL(url).protocol;
      } catch {
        throw new InputError(`${where}.url is not a valid URL: ${url}`);
      }
      if (protocol !== 'http:' && protocol !== 'https:') {
        throw new InputError(`${where}.url must be an http or https URL`);
      }
      return { id, title: feed.getString('title'), url };
    },
  );

  const seen = new Set<string>();
  for (const { id } of feeds) {
    if (seen.has(id)) {
      throw new InputError(`rss.feeds has more than one feed with id "${id}"`);
    }
    seen.add(id);
  }

  const ttlMinutes =
    config.getOptionalNumber('rss.cacheTtlMinutes') ??
    DEFAULT_CACHE_TTL_MINUTES;
  if (ttlMinutes <= 0) {
    throw new InputError('rss.cacheTtlMinutes must be greater than 0');
  }

  return {
    feeds,
    cacheTtlMs: ttlMinutes * 60_000,
    allowPrivateNetworks:
      config.getOptionalBoolean('rss.allowPrivateNetworks') ?? false,
  };
}
