import express from 'express';

/**
 * The calendar's HTTP routes. Events, occurrences and the ICS feed are added
 * to this router as the plugin grows.
 */
export async function createRouter(): Promise<express.Router> {
  const router = express.Router();
  router.use(express.json());

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  return router;
}
