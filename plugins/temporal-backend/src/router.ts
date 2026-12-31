import { HttpAuthService } from '@backstage/backend-plugin-api';
import express from 'express';
import { createOpenApiRouter } from './schema/openapi';
import { ScheduleAction, ScheduleRef } from './Schedules';
import { TemporalController } from './TemporalController';

export interface RouterOptions {
  controller: TemporalController;
  httpAuth: HttpAuthService;
}

type AnyRequest = express.Request<any, any, any, any, any>;

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { controller, httpAuth } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  /** For what is audited, which is not for other services. */
  const userOf = (req: AnyRequest) =>
    httpAuth.credentials(req, { allow: ['user'] });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/namespaces', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.listNamespaces(credentials));
  });

  router.get('/namespaces/:namespace', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await controller.getNamespace(credentials, req.params.namespace));
  });

  router.get('/namespaces/:namespace/workflows', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { namespace } = req.params;
    res.json(
      await controller.listWorkflowRuns(credentials, namespace, req.query),
    );
  });

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId',
    async (req, res) => {
      const credentials = await httpAuth.credentials(req);
      res.json(await controller.getWorkflowRun(credentials, req.params));
    },
  );

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId/payloads',
    async (req, res) => {
      const payloads = await controller.getWorkflowRunPayloads(
        await userOf(req),
        req.params,
        req,
      );
      res.set('Cache-Control', 'no-store').json(payloads);
    },
  );

  router.get('/namespaces/:namespace/schedules', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { namespace } = req.params;
    res.json(await controller.listSchedules(credentials, namespace, req.query));
  });

  router.get(
    '/namespaces/:namespace/schedules/:scheduleId',
    async (req, res) => {
      const credentials = await httpAuth.credentials(req);
      res.json(await controller.getSchedule(credentials, req.params));
    },
  );

  router.get(
    '/namespaces/:namespace/schedules/:scheduleId/payloads',
    async (req, res) => {
      const payloads = await controller.getSchedulePayloads(
        await userOf(req),
        req.params,
        req,
      );
      res.set('Cache-Control', 'no-store').json(payloads);
    },
  );

  async function control(
    req: AnyRequest,
    ref: ScheduleRef,
    type: ScheduleAction['type'],
    note?: string,
  ): Promise<void> {
    await controller.controlSchedule(
      await userOf(req),
      ref,
      { type, note },
      req,
    );
  }

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/pause',
    async (req, res) => {
      await control(req, req.params, 'pause', req.body.note);
      res.status(204).end();
    },
  );

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/unpause',
    async (req, res) => {
      await control(req, req.params, 'unpause', req.body.note);
      res.status(204).end();
    },
  );

  router.post(
    '/namespaces/:namespace/schedules/:scheduleId/trigger',
    async (req, res) => {
      await control(req, req.params, 'trigger');
      res.status(204).end();
    },
  );

  return router;
}
