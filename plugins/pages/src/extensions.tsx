import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { z } from 'zod';

/**
 * A home page widget with the newest published pages that have one or more
 * labels. Place it with `app.extensions` → `page:home` → `defaultConfig`
 * using the component name `PagesFeed`.
 */
export const pagesFeedWidget = HomePageWidgetBlueprint.makeWithOverrides({
  name: 'feed',
  configSchema: {
    labels: z.array(z.string()).default([]),
    match: z.enum(['any', 'all']).default('any'),
    count: z.number().int().min(1).max(50).default(5),
    showOwner: z.boolean().default(true),
    showDate: z.boolean().default(true),
  },
  factory(originalFactory, { config }) {
    return originalFactory({
      name: 'PagesFeed',
      title: 'Pages',
      description: 'The newest published pages that have the configured labels',
      layout: {
        width: { defaultColumns: 4, minColumns: 3 },
        height: { defaultRows: 5, minRows: 3 },
      },
      components: () =>
        import('./components/PagesFeed').then(m => ({
          Content: () =>
            config.labels.length > 0 ? (
              <m.PagesFeed
                labels={config.labels}
                match={config.match}
                count={config.count}
                showOwner={config.showOwner}
                showDate={config.showDate}
              />
            ) : (
              <m.PagesFeedNotConfigured />
            ),
        })),
    });
  },
});
