import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { RSS_PLUGIN_ID } from '@beverts312/backstage-plugin-rss-common';
import { RiRssLine } from '@remixicon/react';
import { RssClient, rssApiRef } from './api';
import { feedWidget } from './extensions';
import { rootRouteRef } from './routes';

export const rssApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: rssApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new RssClient({ discoveryApi, fetchApi }),
    }),
});

export const rssPage = PageBlueprint.make({
  params: {
    path: '/rss',
    title: 'News',
    icon: <RiRssLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/FeedPage').then(m => <m.FeedPage />),
  },
});

/**
 * The rss frontend plugin: a feeds page and a home page widget.
 *
 * @public
 */
export const rssPlugin = createFrontendPlugin({
  pluginId: RSS_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [rssApi, rssPage, feedWidget],
  routes: { root: rootRouteRef },
});
