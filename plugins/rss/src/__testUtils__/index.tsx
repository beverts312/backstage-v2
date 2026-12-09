import { renderInTestApp, renderTestApp } from '@backstage/frontend-test-utils';
import {
  Feed,
  FeedItem,
  FeedItems,
} from '@beverts312/backstage-plugin-rss-common';
import { RssApi, rssApiRef } from '../api';
import { rssPlugin } from '../plugin';

export function makeItem(overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    title: 'Release 1.0',
    link: 'https://example.test/releases/1',
    publishedAt: '2026-12-01T12:00:00.000Z',
    author: 'Ada',
    summary: '<p>Notes for <strong>1.0</strong></p>',
    ...overrides,
  };
}

export function makeFeedItems(
  overrides: Partial<FeedItems> = {},
  feed: Feed = { id: 'releases', title: 'Releases' },
): FeedItems {
  return {
    feed,
    items: [makeItem()],
    fetchedAt: '2026-12-01T12:05:00.000Z',
    stale: false,
    ...overrides,
  };
}

/** A mocked rss API; every method is a jest mock. */
export function mockRssApi(
  feeds: Feed[] = [{ id: 'releases', title: 'Releases' }],
  items: Record<string, FeedItems> = { releases: makeFeedItems() },
): jest.Mocked<RssApi> {
  return {
    listFeeds: jest.fn(async () => feeds),
    listFeedItems: jest.fn(async (feedId: string) => {
      const found = items[feedId];
      if (!found) {
        throw new Error(`no feed ${feedId}`);
      }
      return found;
    }),
  };
}

/** Renders the rss plugin in a test app at `path`. */
export function renderRss(path: string, api: RssApi) {
  return renderTestApp({
    features: [rssPlugin],
    initialRouteEntries: [path],
    apis: [[rssApiRef, api]],
  });
}

/** Renders a component with the rss API available. */
export function renderWithRss(element: JSX.Element, api: RssApi) {
  return renderInTestApp(element, { apis: [[rssApiRef, api]] });
}
