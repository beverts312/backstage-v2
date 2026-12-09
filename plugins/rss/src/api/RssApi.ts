import { createApiRef } from '@backstage/frontend-plugin-api';
import { Feed, FeedItems } from '@beverts312/backstage-plugin-rss-common';

/**
 * The client API of the rss backend.
 *
 * @public
 */
export interface RssApi {
  /** The feeds configured under `rss.feeds`. */
  listFeeds(): Promise<Feed[]>;
  /** The newest items of a feed. */
  listFeedItems(
    feedId: string,
    options?: { limit?: number },
  ): Promise<FeedItems>;
}

/**
 * The API ref of {@link RssApi}.
 *
 * @public
 */
export const rssApiRef = createApiRef<RssApi>({ id: 'plugin.rss.api' });
