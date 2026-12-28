import { Router } from 'express';
import { createOpenApiRouter } from './schema/openapi';

/** Creates the plugin's HTTP API. */
export async function createRouter(): Promise<Router> {
  const router = await createOpenApiRouter();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return router;
}
