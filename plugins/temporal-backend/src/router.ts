import {
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import { temporalNamespaceReadPermission } from '@beverts312/backstage-plugin-temporal-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import express from 'express';
import { createOpenApiRouter } from './schema/openapi';

export interface RouterOptions {
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  temporal: TemporalClientService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { httpAuth, permissions, temporal } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  async function authorize(
    req: express.Request<any, any, any, any, any>,
    permission: BasicPermission,
  ): Promise<void> {
    const credentials = await httpAuth.credentials(req);
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Not allowed: ${permission.name}`);
    }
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

  return router;
}
