import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { RSS_PLUGIN_ID } from '@beverts312/backstage-plugin-rss-common';
import { readRssConfig } from './config';
import { createFeedFetcher } from './fetchFeed';
import { FeedService } from './FeedService';
import { createRouter } from './router';

/**
 * Backend plugin that fetches, parses and caches the feeds in `rss.feeds`.
 *
 * @public
 */
export const rssPlugin = createBackendPlugin({
  pluginId: RSS_PLUGIN_ID,
  register(env) {
    env.registerInit({
      deps: {
        cache: coreServices.cache,
        config: coreServices.rootConfig,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
      },
      async init({ cache, config, httpRouter, logger }) {
        const { feeds, cacheTtlMs, allowPrivateNetworks } =
          readRssConfig(config);
        if (allowPrivateNetworks) {
          logger.warn(
            'rss.allowPrivateNetworks is on: feeds may be fetched from private addresses',
          );
        }

        const feedService = new FeedService({
          feeds,
          cache,
          logger,
          cacheTtlMs,
          fetchFeed: createFeedFetcher({ allowPrivateNetworks }),
        });

        httpRouter.use(await createRouter({ feedService }));
        httpRouter.addAuthPolicy({ path: '/health', allow: 'unauthenticated' });
      },
    });
  },
});
