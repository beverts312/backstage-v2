import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  Policy,
  policyContentSchema,
  policyIdSchema,
  securityPolicyManagePermission,
  securityPolicyReadPermission,
} from '@beverts312/backstage-plugin-security-common';
import express, { Request, Router } from 'express';
import { z } from 'zod';
import { PolicyStore } from './database/PolicyStore';
import { createOpenApiRouter } from './schema/openapi';

/** Enough for the longest description and remediation, in any script. */
const BODY_LIMIT = '1mb';

/** Validates part of a body, or throws an error that names each bad field. */
function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
  name: string,
): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map(
      issue => `${[name, ...issue.path].join('.')}: ${issue.message}`,
    );
    throw new InputError(`Invalid request: ${details.join('; ')}`);
  }
  return result.data;
}

/** Creates the plugin's HTTP API. */
export async function createRouter(options: {
  auditor: AuditorService;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  policies: PolicyStore;
}): Promise<Router> {
  const { auditor, httpAuth, permissions, policies } = options;
  const router = await createOpenApiRouter({
    middleware: [express.json({ limit: BODY_LIMIT })],
  });

  async function authorize(
    credentials: BackstageCredentials,
    permission: BasicPermission,
    action: string,
  ) {
    const [decision] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`You are not allowed to ${action}`);
    }
  }

  const authorizeRead = async (req: Request<any, any, any, any>) =>
    authorize(
      await httpAuth.credentials(req),
      securityPolicyReadPermission,
      'see policies',
    );

  /** Only for users, as every change is recorded with who made it. */
  async function authorizeManage(
    req: Request<any, any, any, any>,
  ): Promise<string> {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(
      credentials,
      securityPolicyManagePermission,
      'manage policies',
    );
    return credentials.principal.userEntityRef;
  }

  /** Makes a change to a policy, and records whether it worked. */
  async function audited(
    req: Request<any, any, any, any>,
    eventId: string,
    meta: Record<string, string | number>,
    change: () => Promise<Policy>,
  ): Promise<Policy> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const policy = await change();
      await event.success({ meta: { revision: policy.revision } });
      return policy;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/policies', async (req, res) => {
    await authorizeRead(req);
    const { q, category, severity, state, limit, offset } = req.query;
    const { targetKind, targetType, targetVendor } = req.query;
    res.json(
      await policies.listPolicies({
        q,
        categories: category,
        severities: severity,
        states: state,
        target: { kind: targetKind, type: targetType, vendor: targetVendor },
        limit: Number(limit ?? 100),
        offset: Number(offset ?? 0),
      }),
    );
  });

  router.post('/policies', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const id = parseOrThrow(policyIdSchema, req.body.id, 'id');
    const content = parseOrThrow(
      policyContentSchema,
      req.body.policy,
      'policy',
    );
    const { comment } = req.body;
    const policy = await audited(req, 'policy-create', { policyId: id }, () =>
      policies.createPolicy(id, { content, authorRef, comment }),
    );
    res.status(201).json(policy);
  });

  router.get('/policies/:policyId', async (req, res) => {
    await authorizeRead(req);
    const { policyId } = req.params;
    const policy = await policies.getPolicy(policyId);
    if (!policy) {
      throw new NotFoundError(`There is no policy '${policyId}'`);
    }
    res.json(policy);
  });

  router.put('/policies/:policyId', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const { policyId } = req.params;
    const { baseRevision, comment } = req.body;
    const content = parseOrThrow(
      policyContentSchema,
      req.body.policy,
      'policy',
    );
    res.json(
      await audited(req, 'policy-update', { policyId, baseRevision }, () =>
        policies.updatePolicy(policyId, {
          content,
          baseRevision,
          authorRef,
          comment,
        }),
      ),
    );
  });

  router.post('/policies/:policyId/state', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const { policyId } = req.params;
    const { state, baseRevision, comment } = req.body;
    res.json(
      await audited(
        req,
        'policy-state-change',
        { policyId, baseRevision, state },
        () =>
          policies.changeState(policyId, {
            state,
            baseRevision,
            authorRef,
            comment,
          }),
      ),
    );
  });

  router.get('/policies/:policyId/revisions', async (req, res) => {
    await authorizeRead(req);
    const { limit, offset } = req.query;
    res.json(
      await policies.listRevisions(req.params.policyId, {
        limit: Number(limit ?? 20),
        offset: Number(offset ?? 0),
      }),
    );
  });

  return router;
}
