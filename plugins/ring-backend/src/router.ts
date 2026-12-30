import { HttpAuthService } from '@backstage/backend-plugin-api';
import { RingService } from '@beverts312/backstage-plugin-ring-node';
import { InputError } from '@backstage/errors';
import express from 'express';
import Router from 'express-promise-router';
import { RingController } from './RingController';
import { createOpenApiRouter } from './schema/openapi';

/** The only routes that work without signing in. */
export const PUBLIC_PATHS = { token: '/oauth/token', webhook: '/webhook' };

/** The statuses for errors that Backstage has none for. */
const STATUSES: Record<string, number> = {
  RingLinkError: 409,
  RingRateLimitError: 429,
};

export interface RouterOptions {
  controller: RingController;
  httpAuth: HttpAuthService;
  ring: RingService;
}

/** What Ring itself calls. */
function createPublicRouter({
  controller,
  ring,
}: RouterOptions): express.Router {
  const router = Router();

  router.post(
    PUBLIC_PATHS.token,
    express.urlencoded({ extended: false, limit: '10kb' }),
    async (req, res) => {
      const { client_id: clientId, code } = req.body ?? {};
      if (typeof clientId !== 'string' || typeof code !== 'string') {
        throw new InputError('client_id and code are required, as a form');
      }
      await controller.receiveCode({ clientId, code });
      res.status(200).end();
    },
  );

  router.post(
    PUBLIC_PATHS.webhook,
    // The signature is of the bytes as they were sent.
    express.raw({ type: () => true, limit: '100kb' }),
    async (req, res) => {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const event = await controller.receiveWebhook(
        body,
        req.header('x-signature'),
      );
      // Ring waits only 5 seconds.
      res.status(200).end();
      if (event) {
        ring.publish(event);
      }
    },
  );

  return router;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { controller, httpAuth } = options;
  const api = await createOpenApiRouter({ middleware: [express.json()] });

  api.get('/link', async (req, res) => {
    res.json(await controller.getLink(await httpAuth.credentials(req)));
  });

  api.post('/link', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.claimLink(credentials, req.body, req));
  });

  api.delete('/link', async (req, res) => {
    await controller.unlink(await httpAuth.credentials(req), req);
    res.status(204).end();
  });

  api.get('/devices', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json({ items: await controller.listDevices(credentials) });
  });

  api.get('/events', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.listEvents(credentials, req.query));
  });

  api.get('/buckets', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.listBuckets(credentials));
  });

  api.get('/exports', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json({ items: await controller.listExports(credentials) });
  });

  api.post('/exports', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.addExports(credentials, req.body, req));
  });

  api.post('/exports/:id/retry', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.retryExport(credentials, req.params.id, req));
  });

  api.get('/devices/:deviceId/snapshot', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { deviceId } = req.params;
    const { at } = req.query;
    // Not in the browser's cache either, as someone else may use it later.
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await controller.getSnapshot(credentials, { deviceId, at }, req));
  });

  api.post('/devices/:deviceId/live', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { deviceId } = req.params;
    const video = await controller.startLive(
      credentials,
      { ...req.body, deviceId },
      req,
    );
    if (res.destroyed) {
      // The page was closed meanwhile, so it can't end this.
      await controller.endLive(credentials, video.id);
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(201).json(video);
  });

  api.delete('/live/:id', async (req, res) => {
    await controller.endLive(await httpAuth.credentials(req), req.params.id);
    res.status(204).end();
  });

  const setStatus: express.ErrorRequestHandler = (error, _req, _res, next) => {
    const status = STATUSES[error?.name];
    next(status ? Object.assign(error, { status }) : error);
  };
  const router = Router();
  router.use(createPublicRouter(options));
  router.use(api);
  router.use(setStatus);
  return router;
}
