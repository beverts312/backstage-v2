import { HttpAuthService } from '@backstage/backend-plugin-api';
import express from 'express';
import Router from 'express-promise-router';
import { AssetWorkflows } from './AssetWorkflows';

/**
 * Serves `/workflows/:namespace/:name` to editors of an asset: `GET` gives the workflows
 * that they may run on it, and `POST /workflows/:namespace/:name/:workflow` starts one.
 */
export function createWorkflowRouter(options: {
  assetWorkflows: AssetWorkflows;
  httpAuth: HttpAuthService;
}): express.Router {
  const { assetWorkflows, httpAuth } = options;
  const router = Router();

  router.get('/workflows/:namespace/:name', async (req, res) => {
    const { namespace, name } = req.params;
    const credentials = await httpAuth.credentials(req);
    const body = await assetWorkflows.list(credentials, { namespace, name });
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/workflows/:namespace/:name/:workflow', async (req, res) => {
    const { namespace, name, workflow } = req.params;
    const body = await assetWorkflows.start(
      await httpAuth.credentials(req),
      { namespace, name },
      workflow,
      req,
    );
    res.status(202).json(body);
  });

  return router;
}
