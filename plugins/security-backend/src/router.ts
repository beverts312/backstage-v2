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
  reportSchema,
  securityPolicyManagePermission,
  securityPolicyReadPermission,
  securityReportCreatePermission,
} from '@beverts312/backstage-plugin-security-common';
import express, { Request, Router } from 'express';
import { z } from 'zod';
import { PolicyStore } from './database/PolicyStore';
import { ReportIngestor } from './reports/ReportIngestor';
import { createOpenApiRouter } from './schema/openapi';

/** Enough for the longest description and remediation, in any script. */
const BODY_LIMIT = '1mb';

/** Enough for thousands of results with messages. */
const REPORT_BODY_LIMIT = '10mb';

/** How many problems with a request to name. */
const MAX_ISSUES = 10;

/** Validates part of a body, or throws an error that names each bad field. */
function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
  name?: string,
): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const { issues } = result.error;
    const details = issues.slice(0, MAX_ISSUES).map(issue => {
      const path = [...(name ? [name] : []), ...issue.path].join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    });
    if (issues.length > MAX_ISSUES) {
      details.push(`and ${issues.length - MAX_ISSUES} more`);
    }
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
  reports: ReportIngestor;
}): Promise<Router> {
  const { auditor, httpAuth, permissions, policies, reports } = options;
  const reportBody = express.json({ limit: REPORT_BODY_LIMIT });
  const router = await createOpenApiRouter({
    middleware: [
      (req, res, next) =>
        req.path === '/reports' ? reportBody(req, res, next) : next(),
      // Skips a body that was already parsed.
      express.json({ limit: BODY_LIMIT }),
    ],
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

  /** Makes a change, and records whether it worked. */
  async function audited<T>(
    req: Request<any, any, any, any>,
    eventId: string,
    meta: Record<string, string | number>,
    change: () => Promise<T>,
    resultMeta: (result: T) => Record<string, string | number>,
  ): Promise<T> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const result = await change();
      await event.success({ meta: resultMeta(result) });
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  const revisionOf = ({ revision }: Policy) => ({ revision });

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
    const policy = await audited(
      req,
      'policy-create',
      { policyId: id },
      () => policies.createPolicy(id, { content, authorRef, comment }),
      revisionOf,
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
      await audited(
        req,
        'policy-update',
        { policyId, baseRevision },
        () =>
          policies.updatePolicy(policyId, {
            content,
            baseRevision,
            authorRef,
            comment,
          }),
        revisionOf,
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
        revisionOf,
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

  router.post('/reports', async (req, res) => {
    // Who reports is the source of the results, so it can't be a user.
    const credentials = await httpAuth.credentials(req, { allow: ['service'] });
    await authorize(
      credentials,
      securityReportCreatePermission,
      'report results',
    );
    const report = parseOrThrow(reportSchema, req.body);
    res.json(
      await audited(
        req,
        'report-create',
        {
          source: credentials.principal.subject,
          scope: report.scope,
          status: report.status,
        },
        () => reports.ingest(report, credentials),
        ({ entityRef, outcome, findings, notRecorded }) => ({
          entityRef,
          outcome,
          ...findings,
          notRecorded: notRecorded.length,
        }),
      ),
    );
  });

  return router;
}
