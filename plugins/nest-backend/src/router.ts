import { HttpAuthService } from '@backstage/backend-plugin-api';
import express from 'express';
import { NestController } from './NestController';
import { createOpenApiRouter } from './schema/openapi';

/** The statuses for errors that Backstage has none for. */
const STATUSES: Record<string, number> = {
  // Google failed, not this backend.
  NestCommandError: 502,
  NestRateLimitError: 429,
};

export interface RouterOptions {
  controller: NestController;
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

  router.get('/thermostats', async (req, res) => {
    res.json(await controller.list(await httpAuth.credentials(req)));
  });

  router.get('/thermostats/:deviceId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.get(credentials, req.params.deviceId));
  });

  router.patch('/thermostats/:deviceId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const { deviceId } = req.params;
    res.json(await controller.change(credentials, deviceId, req.body, req));
  });

  const setStatus: express.ErrorRequestHandler = (error, _req, _res, next) => {
    const status = STATUSES[error?.name];
    next(status ? Object.assign(error, { status }) : error);
  };
  router.use(setStatus);

  return router;
}
