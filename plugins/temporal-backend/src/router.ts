import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
  toError,
} from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  temporalNamespaceReadPermission,
  temporalWorkflowPayloadReadPermission,
  temporalWorkflowReadPermission,
} from '@beverts312/backstage-plugin-temporal-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import express from 'express';
import { createOpenApiRouter } from './schema/openapi';
import { WorkflowRuns } from './WorkflowRuns';

export interface RouterOptions {
  auditor: AuditorService;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  permissions: PermissionsService;
  temporal: TemporalClientService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { auditor, httpAuth, logger, permissions, temporal } = options;
  const runs = new WorkflowRuns({ logger, temporal });
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  async function check(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ): Promise<void> {
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Not allowed: ${permission.name}`);
    }
  }

  async function authorize(
    req: express.Request<any, any, any, any, any>,
    permission: BasicPermission,
  ): Promise<void> {
    await check(await httpAuth.credentials(req), permission);
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/namespaces', async (req, res) => {
    await authorize(req, temporalNamespaceReadPermission);
    const { connections, namespaces } = await temporal.listNamespaces();
    res.json({ connections, items: namespaces });
  });

  router.get('/namespaces/:namespace', async (req, res) => {
    await authorize(req, temporalNamespaceReadPermission);
    // Refuses a namespace that isn't configured, as getClient does.
    const namespace = await temporal.getNamespace(req.params.namespace);
    if (namespace.error === 'not-found') {
      throw new NotFoundError(
        `Temporal '${namespace.connection}' has no namespace '${namespace.name}'`,
      );
    }
    if (namespace.error) {
      throw new ServiceUnavailableError(
        `Temporal '${namespace.connection}' is unavailable`,
      );
    }
    res.json(namespace);
  });

  router.get('/namespaces/:namespace/workflows', async (req, res) => {
    await authorize(req, temporalWorkflowReadPermission);
    res.json(await runs.list(req.params.namespace, req.query));
  });

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId',
    async (req, res) => {
      await authorize(req, temporalWorkflowReadPermission);
      res.json(await runs.get(req.params));
    },
  );

  router.get(
    '/namespaces/:namespace/workflows/:workflowId/runs/:runId/payloads',
    async (req, res) => {
      // Permission checks always allow services, so these are only for users.
      const credentials = await httpAuth.credentials(req, { allow: ['user'] });
      const { namespace, workflowId, runId } = req.params;
      const event = await auditor.createEvent({
        eventId: 'workflow-payload-read',
        severityLevel: 'medium',
        request: req as unknown as express.Request,
        meta: { namespace, workflowId, runId },
      });
      try {
        await check(credentials, temporalWorkflowPayloadReadPermission);
        const payloads = await runs.getPayloads(req.params);
        await event.success();
        res.set('Cache-Control', 'no-store').json(payloads);
      } catch (e) {
        await event.fail({ error: toError(e) });
        throw e;
      }
    },
  );

  return router;
}
