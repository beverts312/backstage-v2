import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { z } from 'zod';

/**
 * A home page widget with the newest items of one feed. Place it with
 * `app.extensions` → `page:home` → `defaultConfig` using the component name
 * `RssFeed`.
 */
export const feedWidget = HomePageWidgetBlueprint.makeWithOverrides({
  name: 'feed',
  configSchema: {
    feed: z.string().optional(),
    count: z.number().int().min(1).max(50).default(5),
    showSummaries: z.boolean().default(true),
  },
  factory(originalFactory, { config }) {
    return originalFactory({
      name: 'RssFeed',
      title: 'News feed',
      description: 'The newest items of a configured RSS or Atom feed',
      layout: {
        width: { defaultColumns: 4, minColumns: 3 },
        height: { defaultRows: 5, minRows: 3 },
      },
      components: () =>
        import('./components/Feed').then(m => ({
          Content: () =>
            config.feed ? (
              <m.Feed
                feed={config.feed}
                count={config.count}
                showSummaries={config.showSummaries}
              />
            ) : (
              <m.FeedNotConfigured />
            ),
        })),
    });
  },
});
