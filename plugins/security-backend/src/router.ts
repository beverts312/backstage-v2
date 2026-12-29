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
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  Exemption,
  exemptionCommentSchema,
  exemptionRequestSchema,
  frameworkContentSchema,
  frameworkIdSchema,
  Policy,
  policyContentSchema,
  policyIdSchema,
  reportSchema,
  securityExemptionApprovePermission,
  securityExemptionRequestPermission,
  securityFindingReadPermission,
  securityPolicyManagePermission,
  securityPolicyReadPermission,
  securityReportCreatePermission,
} from '@beverts312/backstage-plugin-security-common';
import { createConditionTransformer } from '@backstage/plugin-permission-node';
import { stringifyEntityRef } from '@backstage/catalog-model';
import express, { Request, Router } from 'express';
import { z } from 'zod';
import { isApplicationKind } from './catalog/entities';
import { ExemptionStore } from './database/ExemptionStore';
import { FrameworkStore } from './database/FrameworkStore';
import { PolicyStore } from './database/PolicyStore';
import { VulnerabilityStore } from './database/VulnerabilityStore';
import {
  isEntityOwner,
  SecurityEntityAccess,
  SecurityEntityFilter,
} from './permissions';
import { parseBundle } from './policies/parseBundle';
import { PostureService } from './posture/PostureService';
import { ReportIngestor } from './reports/ReportIngestor';
import { createOpenApiRouter } from './schema/openapi';

/** Enough for the longest description and remediation, in any script. */
const BODY_LIMIT = '1mb';

/** Enough for thousands of results with messages. */
const REPORT_BODY_LIMIT = '10mb';

/** Enough for thousands of policies with long texts. */
const IMPORT_BODY_LIMIT = '20mb';

/** Enough for thousands of controls with notes and policies. */
const FRAMEWORK_BODY_LIMIT = '10mb';

/** How many problems with a request to name. */
const MAX_ISSUES = 10;

/** A timestamp in a query. */
const timeSchema = z.iso
  .datetime({ offset: true })
  .transform(value => new Date(value))
  .optional();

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
  exemptions: ExemptionStore;
  frameworks: FrameworkStore;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  policies: PolicyStore;
  posture: PostureService;
  reports: ReportIngestor;
  vulnerabilities: VulnerabilityStore;
}): Promise<Router> {
  const { auditor, exemptions, frameworks, httpAuth, permissions } = options;
  const { policies, posture, reports, vulnerabilities } = options;
  const reportBody = express.json({ limit: REPORT_BODY_LIMIT });
  const importBody = express.json({ limit: IMPORT_BODY_LIMIT });
  const frameworkBody = express.json({ limit: FRAMEWORK_BODY_LIMIT });
  const router = await createOpenApiRouter({
    middleware: [
      (req, res, next) =>
        req.path === '/reports' ? reportBody(req, res, next) : next(),
      (req, res, next) =>
        req.path === '/policies/import' ? importBody(req, res, next) : next(),
      (req, res, next) =>
        /^\/frameworks(\/|$)/.test(req.path)
          ? frameworkBody(req, res, next)
          : next(),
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

  const toEntityFilter = createConditionTransformer<
    SecurityEntityFilter,
    [typeof isEntityOwner]
  >([isEntityOwner]);

  /** Which entities the caller has a permission for. */
  async function authorizeEntities(
    credentials: BackstageCredentials,
    permission: ResourcePermission,
    action: string,
  ): Promise<SecurityEntityAccess> {
    const [decision] = await permissions.authorizeConditional(
      [{ permission }],
      { credentials },
    );
    if (decision.result === AuthorizeResult.DENY) {
      throw new NotAllowedError(`You are not allowed to ${action}`);
    }
    return decision.result === AuthorizeResult.CONDITIONAL
      ? toEntityFilter(decision.conditions)
      : 'all';
  }

  /** Which entities the caller may see the findings of. */
  const authorizeFindings = async (req: Request<any, any, any, any>) =>
    authorizeEntities(
      await httpAuth.credentials(req),
      securityFindingReadPermission,
      'see findings',
    );

  /** The result for one entity, or an error if there is none. */
  function found<T>(
    result: T | undefined,
    entityRef: string,
    access: SecurityEntityAccess,
  ): T {
    if (result) {
      return result;
    }
    if (access === 'all') {
      throw new NotFoundError(`There is no entity '${entityRef}'`);
    }
    // The same for one that doesn't exist, as that isn't theirs to know.
    throw new NotAllowedError(
      `You are not allowed to see the findings of '${entityRef}'`,
    );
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
    meta: Record<string, string | number | boolean>,
    change: () => Promise<T>,
    resultMeta: (result: T) => Record<string, string | number | boolean>,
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

  const subjectOf = ({ entityRef, policy, vulnerability }: Exemption) => ({
    entityRef,
    ...(policy && { policyId: policy.id }),
    ...(vulnerability && { vulnerabilityId: vulnerability.id }),
  });

  const revisionOf = ({ revision }: Pick<Policy, 'revision'>) => ({ revision });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/policies', async (req, res) => {
    await authorizeRead(req);
    const { q, category, severity, state, limit, offset } = req.query;
    const { targetKind, targetType, targetVendor, withDescription } = req.query;
    res.json(
      await policies.listPolicies({
        q,
        categories: category,
        severities: severity,
        states: state,
        target: { kind: targetKind, type: targetType, vendor: targetVendor },
        withDescription,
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

  router.get('/policy-categories', async (req, res) => {
    await authorizeRead(req);
    res.json({ items: await policies.listCategories() });
  });

  router.post('/policies/import', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const { bundle, dryRun = false, overwrite, keep, comment } = req.body;
    const { overwriteFrameworks, keepFrameworks } = req.body;
    const {
      policies: parsed,
      frameworks: parsedFrameworks,
      errors,
    } = parseBundle(bundle);
    const run = async () => {
      const result = await policies.importPolicies(parsed, {
        authorRef,
        comment: comment ?? 'Imported',
        overwrite,
        keep,
        frameworks: parsedFrameworks,
        frameworkDecisions: {
          overwrite: overwriteFrameworks,
          keep: keepFrameworks,
        },
        // Still says what the others would do.
        dryRun: dryRun || errors.length > 0,
      });
      return { ...result, errors: [...errors, ...result.errors] };
    };
    res.json(
      // One that can't change anything isn't worth an event.
      dryRun
        ? await run()
        : await audited(
            req,
            'policy-import',
            {
              policies: parsed.length,
              frameworks: parsedFrameworks.length,
            },
            run,
            ({
              applied,
              summary,
              frameworks: { summary: changed },
              errors: { length },
            }) => ({
              applied,
              ...summary,
              frameworksCreated: changed.create,
              frameworksUpdated: changed.update,
              errors: length,
            }),
          ),
    );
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

  router.get('/policies/:policyId/controls', async (req, res) => {
    await authorizeRead(req);
    const { policyId } = req.params;
    res.json({ items: await frameworks.listControlsOf(policyId) });
  });

  router.get('/frameworks', async (req, res) => {
    await authorizeRead(req);
    res.json({ items: await frameworks.listFrameworks() });
  });

  router.post('/frameworks', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const id = parseOrThrow(frameworkIdSchema, req.body.id, 'id');
    const content = parseOrThrow(
      frameworkContentSchema,
      req.body.framework,
      'framework',
    );
    const framework = await audited(
      req,
      'framework-create',
      { frameworkId: id },
      () => frameworks.createFramework(id, { content, authorRef }),
      revisionOf,
    );
    res.status(201).json(framework);
  });

  router.get('/framework-postures', async (req, res) => {
    await authorizeRead(req);
    const access = await authorizeFindings(req);
    res.json(
      await posture.listFrameworks(await frameworks.listMappings(), access),
    );
  });

  router.get('/frameworks/:frameworkId', async (req, res) => {
    await authorizeRead(req);
    res.json(await frameworks.getFramework(req.params.frameworkId));
  });

  router.put('/frameworks/:frameworkId', async (req, res) => {
    const authorRef = await authorizeManage(req);
    const { frameworkId } = req.params;
    const { baseRevision } = req.body;
    const content = parseOrThrow(
      frameworkContentSchema,
      req.body.framework,
      'framework',
    );
    res.json(
      await audited(
        req,
        'framework-update',
        { frameworkId, baseRevision },
        () =>
          frameworks.updateFramework(frameworkId, {
            content,
            baseRevision,
            authorRef,
          }),
        revisionOf,
      ),
    );
  });

  router.delete('/frameworks/:frameworkId', async (req, res) => {
    await authorizeManage(req);
    const { frameworkId } = req.params;
    const baseRevision = Number(req.query.baseRevision);
    await audited(
      req,
      'framework-delete',
      { frameworkId, baseRevision },
      () => frameworks.deleteFramework(frameworkId, baseRevision),
      () => ({}),
    );
    res.status(204).end();
  });

  router.get('/frameworks/:frameworkId/posture', async (req, res) => {
    await authorizeRead(req);
    const access = await authorizeFindings(req);
    const { id } = await frameworks.getFramework(req.params.frameworkId);
    // Without controls it has no mapping.
    const [mapping = { controls: [] }] = await frameworks.listMappings(id);
    res.json(await posture.getFramework(mapping, access));
  });

  router.get('/overview', async (req, res) => {
    res.json(await posture.getOverview(await authorizeFindings(req)));
  });

  router.get('/entities', async (req, res) => {
    const access = await authorizeFindings(req);
    const { compliance, kind, type, ownerRef, limit, offset } = req.query;
    res.json(
      await posture.listEntities({
        access,
        compliance,
        kinds: kind,
        types: type,
        ownerRefs: ownerRef,
        limit: Number(limit ?? 100),
        offset: Number(offset ?? 0),
      }),
    );
  });

  router.get('/entities/:kind/:namespace/:name/posture', async (req, res) => {
    const access = await authorizeFindings(req);
    const entityRef = stringifyEntityRef(req.params);
    res.json(
      found(await posture.getEntity(entityRef, access), entityRef, access),
    );
  });

  router.get(
    '/applications/:kind/:namespace/:name/posture',
    async (req, res) => {
      const access = await authorizeFindings(req);
      if (!isApplicationKind(req.params.kind)) {
        throw new InputError('Only a System or Component is an application');
      }
      const entityRef = stringifyEntityRef(req.params);
      res.json(
        found(
          await posture.getApplication(entityRef, access),
          entityRef,
          access,
        ),
      );
    },
  );

  router.get('/findings', async (req, res) => {
    const access = await authorizeFindings(req);
    const { query } = req;
    const firstSeenBefore = parseOrThrow(
      timeSchema,
      query.firstSeenBefore,
      'firstSeenBefore',
    );
    res.json(
      await posture.listFindings({
        entities: {
          access,
          entityRef: query.entityRef,
          applicationRef: query.applicationRef,
          ownerRefs: query.ownerRef,
          kind: query.entityKind,
          types: query.entityType,
        },
        state: query.state ?? 'open',
        type: query.type,
        severities: query.severity,
        policyId: query.policyId,
        vulnerabilityId: query.vulnerabilityId,
        firstSeenBefore,
        exempt: query.exempt,
        sort: query.sort ?? 'severity',
        limit: Number(query.limit ?? 100),
        offset: Number(query.offset ?? 0),
      }),
    );
  });

  router.get('/vulnerabilities', async (req, res) => {
    const access = await authorizeFindings(req);
    const { q, severity, ownerRef, exempt, limit, offset } = req.query;
    res.json(
      await vulnerabilities.listVulnerabilities({
        entities: { access, ownerRefs: ownerRef },
        q,
        severities: severity,
        exempt,
        limit: Number(limit ?? 100),
        offset: Number(offset ?? 0),
      }),
    );
  });

  router.get('/vulnerabilities/:vulnerabilityId', async (req, res) => {
    const access = await authorizeFindings(req);
    const { vulnerabilityId } = req.params;
    const vulnerability = await vulnerabilities.getVulnerability(
      vulnerabilityId,
      { access },
    );
    if (!vulnerability) {
      // The same whether others have it, as that isn't the caller's to know.
      throw new NotFoundError(
        `'${vulnerabilityId}' isn't open on any entity whose findings you may see`,
      );
    }
    res.json(vulnerability);
  });

  router.get('/exemptions', async (req, res) => {
    const access = await authorizeFindings(req);
    const { query } = req;
    const { entityRef, applicationRef, policyId, vulnerabilityId } = query;
    res.json(
      await exemptions.listExemptions({
        entities: { access, entityRef, applicationRef },
        states: query.state,
        policyId,
        vulnerabilityId,
        endsBefore: parseOrThrow(timeSchema, query.endsBefore, 'endsBefore'),
        sort: query.sort ?? 'newest',
        limit: Number(query.limit ?? 100),
        offset: Number(query.offset ?? 0),
      }),
    );
  });

  router.post('/exemptions', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const input = parseOrThrow(exemptionRequestSchema, req.body);
    const canSee = await authorizeFindings(req);
    const canRequest = await authorizeEntities(
      credentials,
      securityExemptionRequestPermission,
      'request exemptions',
    );
    const { entityRef, policyId, vulnerabilityId } = input;
    // The answers say what applies to it and was found in it.
    if (!(await posture.isVisible(entityRef, canSee))) {
      found(undefined, entityRef, canSee);
    }
    if (!(await posture.isVisible(entityRef, canRequest))) {
      throw new NotAllowedError(
        `You are not allowed to request exemptions for '${entityRef}'`,
      );
    }
    const exemption = await audited(
      req,
      'exemption-request',
      {
        entityRef,
        ...(policyId !== undefined && { policyId }),
        ...(vulnerabilityId !== undefined && { vulnerabilityId }),
        reason: input.reason,
        comment: input.comment,
        endsAt: input.endsAt.toISOString(),
      },
      () => exemptions.request(input, credentials.principal.userEntityRef),
      result => ({
        ...subjectOf(result),
        exemptionId: result.id,
        startsAt: result.startsAt,
      }),
    );
    res.status(201).json(exemption);
  });

  router.post('/exemptions/:exemptionId/decisions', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    await authorize(
      credentials,
      securityExemptionApprovePermission,
      'decide about exemptions',
    );
    const access = await authorizeFindings(req);
    const { exemptionId } = req.params;
    const { decision } = req.body;
    const comment = parseOrThrow(
      exemptionCommentSchema,
      req.body.comment,
      'comment',
    );
    const authorRef = credentials.principal.userEntityRef;
    res.json(
      await audited(
        req,
        `exemption-${decision}`,
        { exemptionId, comment },
        () =>
          exemptions.decide(exemptionId, {
            entities: { access },
            decision,
            authorRef,
            comment,
          }),
        result => ({
          ...subjectOf(result),
          isOwnRequest: result.steps[0].authorRef === authorRef,
        }),
      ),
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
