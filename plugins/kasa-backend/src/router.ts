import { HttpAuthService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import express from 'express';
import { KasaController } from './KasaController';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  controller: KasaController;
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

  router.get('/devices', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json({ items: await controller.list(credentials) });
  });

  router.get('/devices/:kind/:namespace/:name', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.get(credentials, stringifyEntityRef(req.params)));
  });

  router.patch('/devices/:kind/:namespace/:name', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const entityRef = stringifyEntityRef(req.params);
    res.json(await controller.change(credentials, entityRef, req.body, req));
  });

  const setStatus: express.ErrorRequestHandler = (error, _req, _res, next) => {
    // The device failed, not this backend.
    next(
      error?.name === 'KasaCommandError'
        ? Object.assign(error, { status: 502 })
        : error,
    );
  };
  router.use(setStatus);

  return router;
}
