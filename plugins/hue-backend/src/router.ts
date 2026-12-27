import { HttpAuthService } from '@backstage/backend-plugin-api';
import express from 'express';
import { HueController } from './HueController';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  controller: HueController;
  httpAuth: HttpAuthService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { controller, httpAuth } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/resources', async (req, res) => {
    res.json(await controller.list(await httpAuth.credentials(req)));
  });

  router.get('/bridges/:bridge/resources/:resourceId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.get(credentials, req.params));
  });

  router.patch('/bridges/:bridge/resources/:resourceId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    try {
      res.json(await controller.change(credentials, req.params, req.body, req));
    } catch (error) {
      if ((error as Error).name === 'HueCommandError') {
        // The bridge failed, not this backend.
        Object.assign(error as Error, { status: 502 });
      }
      throw error;
    }
  });

  return router;
}
