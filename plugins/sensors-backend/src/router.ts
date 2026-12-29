import { HttpAuthService } from '@backstage/backend-plugin-api';
import express from 'express';
import { createOpenApiRouter } from './schema/openapi';
import { SensorController } from './SensorController';

export interface RouterOptions {
  controller: SensorController;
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

  router.get('/sensors/:kind/:namespace/:name', async (req, res) => {
    const { kind, namespace, name } = req.params;
    const ref = `${kind}:${namespace}/${name}`;
    res.json(await controller.get(await httpAuth.credentials(req), ref));
  });

  router.post('/sensors/by-refs', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.getAll(credentials, req.body.entityRefs));
  });

  return router;
}
