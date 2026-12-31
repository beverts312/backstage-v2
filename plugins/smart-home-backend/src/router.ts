import { HttpAuthService } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  DEVICE_KIND,
  DeviceChange,
} from '@beverts312/backstage-plugin-smart-home-common';
import express from 'express';
import { DeviceController } from './DeviceController';
import { createOpenApiRouter } from './schema/openapi';

const refOf = (params: { namespace: string; name: string }) =>
  stringifyEntityRef({ kind: DEVICE_KIND, ...params });

/** Not in the browser's cache either, as someone else may use it later. */
const noStore = (res: { setHeader(name: string, value: string): unknown }) =>
  res.setHeader('Cache-Control', 'private, no-store');

export async function createRouter(options: {
  controller: DeviceController;
  httpAuth: HttpAuthService;
}): Promise<express.Router> {
  const { controller, httpAuth } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/providers', async (req, res) => {
    res.json(await controller.listProviders(await httpAuth.credentials(req)));
  });

  router.post('/devices/by-refs', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { capabilities, entityRefs } = req.body;
    res.json(await controller.getAll(credentials, entityRefs, capabilities));
  });

  router.get('/devices/:namespace/:name', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.get(credentials, refOf(req.params)));
  });

  router.patch('/devices/:namespace/:name', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    // The controller checks that it is exactly one.
    const change = req.body as DeviceChange;
    res.json(
      await controller.change(credentials, refOf(req.params), change, req),
    );
  });

  router.get('/devices/:namespace/:name/snapshot', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    noStore(res);
    res.json(await controller.getSnapshot(credentials, refOf(req.params), req));
  });

  router.post('/devices/:namespace/:name/live', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const video = await controller.startLive(
      credentials,
      refOf(req.params),
      req.body,
      req,
    );
    if (res.destroyed) {
      // The page was closed meanwhile, so it can't end this.
      await controller.endLive(credentials, video.id);
      return;
    }
    noStore(res);
    res.status(201).json(video);
  });

  router.delete('/live/:id', async (req, res) => {
    await controller.endLive(await httpAuth.credentials(req), req.params.id);
    res.status(204).end();
  });

  return router;
}
