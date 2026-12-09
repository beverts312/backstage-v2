import express from 'express';
import { FeedService } from './FeedService';
import { createOpenApiRouter } from './schema/openapi';
import { DEFAULT_ITEMS } from '@beverts312/backstage-plugin-rss-common';

export interface RouterOptions {
  feedService: FeedService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { feedService } = options;
  const router = await createOpenApiRouter();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/feeds', (_req, res) => {
    res.json({ items: feedService.listFeeds() });
  });

  router.get('/feeds/:feedId/items', async (req, res) => {
    const limit = req.query.limit ?? DEFAULT_ITEMS;
    res.json(await feedService.getItems(req.params.feedId, limit));
  });

  return router;
}
