import {
  AuditorService,
  BackstageCredentials,
  BackstageUserPrincipal,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  ChangeRequest,
  GLOSSARY_TERM_RESOURCE_TYPE,
  GlossaryTerm,
  glossaryChangeRequestCreatePermission,
  glossaryChangeRequestReviewPermission,
  glossaryTermCreatePermission,
  glossaryTermDeletePermission,
  glossaryTermReadPermission,
  glossaryTermUpdatePermission,
  parseGlossaryCsv,
  termInputSchema,
  termOwnerRefSchema,
} from '@beverts312/backstage-plugin-glossary-common';
import {
  AuthorizeResult,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  PermissionRuleset,
  createConditionTransformer,
} from '@backstage/plugin-permission-node';
import express from 'express';
import { z } from 'zod';
import { GlossaryStore, TermNameConflictError } from './database/GlossaryStore';
import { GlossaryTermAccess, GlossaryTermFilter } from './permissions';
import { createOpenApiRouter } from './schema/openapi';

/**
 * The body limit for a CSV import. The CSV may be up to 2,000,000 characters,
 * which as JSON-escaped UTF-8 can take several bytes each.
 */
const IMPORT_BODY_LIMIT = '10mb';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RouterOptions {
  store: GlossaryStore;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  auditor: AuditorService;
  /** The registered rules for glossary terms, to turn conditions into SQL. */
  termRuleset: PermissionRuleset<
    GlossaryTerm,
    GlossaryTermFilter,
    typeof GLOSSARY_TERM_RESOURCE_TYPE
  >;
}

/** Turns a failed zod parse into an InputError naming each bad field. */
function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
  prefix?: string,
): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues
      .map(issue => {
        const path = [prefix, ...issue.path].filter(p => p !== undefined);
        return path.length > 0
          ? `${path.join('.')}: ${issue.message}`
          : issue.message;
      })
      .join('; ');
    throw new InputError(`Invalid request: ${details}`);
  }
  return result.data;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { store, httpAuth, permissions, auditor, termRuleset } = options;
  const importBody = express.json({ limit: IMPORT_BODY_LIMIT });
  const router = await createOpenApiRouter({
    middleware: [
      (req, res, next) =>
        req.method === 'POST' && req.path === '/terms/import'
          ? importBody(req, res, next)
          : next(),
      // Skips bodies that were already parsed above.
      express.json(),
    ],
  });
  const toTermFilter = createConditionTransformer(termRuleset);

  /** Which terms the caller has a term permission on, as a SQL filter. */
  async function termAccess(
    credentials: BackstageCredentials,
    permission: ResourcePermission<typeof GLOSSARY_TERM_RESOURCE_TYPE>,
  ): Promise<GlossaryTermAccess> {
    const [decision] = await permissions.authorizeConditional(
      [{ permission }],
      { credentials },
    );
    if (decision.result === AuthorizeResult.CONDITIONAL) {
      return toTermFilter(decision.conditions);
    }
    return decision.result === AuthorizeResult.ALLOW ? 'all' : 'none';
  }

  /** Whether the caller may create terms directly. */
  async function canCreateTerms(credentials: BackstageCredentials) {
    const [decision] = await permissions.authorize(
      [{ permission: glossaryTermCreatePermission }],
      { credentials },
    );
    return decision.result === AuthorizeResult.ALLOW;
  }

  /** Allows a resource permission on one term, or throws. */
  async function authorizeTerm(
    credentials: BackstageCredentials,
    permission:
      | typeof glossaryTermReadPermission
      | typeof glossaryTermUpdatePermission
      | typeof glossaryTermDeletePermission,
    term: GlossaryTerm,
  ) {
    const [decision] = await permissions.authorize(
      [{ permission, resourceRef: term.id }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(
        `You are not allowed to ${permission.attributes.action} this term`,
      );
    }
  }

  /**
   * Finds a live term by ID or slug that the caller may read. A term the
   * caller may not read is reported as missing.
   */
  async function readableTerm(
    credentials: BackstageCredentials,
    termRef: string,
  ): Promise<GlossaryTerm> {
    const term =
      (UUID.test(termRef)
        ? await store.getTerm(termRef.toLowerCase())
        : undefined) ?? (await store.getTermBySlug(termRef));
    if (!term) {
      throw new NotFoundError(`Term '${termRef}' not found`);
    }
    try {
      await authorizeTerm(credentials, glossaryTermReadPermission, term);
    } catch {
      throw new NotFoundError(`Term '${termRef}' not found`);
    }
    return term;
  }

  /**
   * Runs a write, recording an audit event for it. A name or alias collision
   * is answered with 409 and the conflicting term. `successMeta` adds to the
   * event's metadata from the result; by default it records the term ID.
   */
  async function audited<T>(
    req: express.Request,
    res: express.Response,
    eventId: string,
    meta: Record<string, string>,
    fn: () => Promise<T>,
    successMeta: (result: T) => Record<string, string> | undefined = result => {
      const termId = (result as { id?: string } | undefined)?.id;
      return termId ? { termId } : undefined;
    },
  ): Promise<T | undefined> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const result = await fn();
      const extra = successMeta(result);
      await event.success(extra ? { meta: extra } : undefined);
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      if (error instanceof TermNameConflictError) {
        res.status(409).json({
          error: { name: error.name, message: error.message },
          request: { method: req.method, url: req.originalUrl },
          response: { statusCode: 409 },
          conflictingTerm: error.conflictingTerm,
          conflictingAlias: error.alias,
        });
        return undefined;
      }
      throw error;
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/terms', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { q, letter, limit, offset } = req.query;
    const ownerRef =
      req.query.ownerRef === undefined
        ? undefined
        : parseOrThrow(termOwnerRefSchema, req.query.ownerRef, 'ownerRef');

    res.json(
      await store.listTerms({
        q,
        letter,
        ownerRef,
        access: await termAccess(credentials, glossaryTermReadPermission),
        limit: limit === undefined ? undefined : Number(limit),
        offset: offset === undefined ? undefined : Number(offset),
      }),
    );
  });

  router.post('/terms', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    if (!(await canCreateTerms(credentials))) {
      throw new NotAllowedError('You are not allowed to create terms');
    }
    const input = parseOrThrow(termInputSchema, req.body);

    const term = await audited(
      req,
      res,
      'term-create',
      { name: input.name },
      () =>
        store.createTerm({
          input,
          authorRef: credentials.principal.userEntityRef,
        }),
    );
    if (term) {
      res.status(201).json(term);
    }
  });

  router.post('/terms/import', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    if (!(await canCreateTerms(credentials))) {
      throw new NotAllowedError('You are not allowed to import terms');
    }
    const { csv, dryRun = false } = req.body;
    const parsed = parseGlossaryCsv(csv);
    if (parsed.errors.length > 0) {
      res.json({
        applied: false,
        summary: { created: 0, updated: 0, unchanged: 0 },
        rows: [],
        errors: parsed.errors,
      });
      return;
    }

    const result = await audited(
      req,
      res,
      'term-import',
      { rows: String(parsed.rows.length), dryRun: String(dryRun) },
      () =>
        store.importTerms({
          rows: parsed.rows,
          authorRef: credentials.principal.userEntityRef,
          dryRun,
        }),
      ({ applied, summary, errors }) => ({
        applied: String(applied),
        created: String(summary.created),
        updated: String(summary.updated),
        unchanged: String(summary.unchanged),
        errors: String(errors.length),
      }),
    );
    res.json(result);
  });

  router.get('/terms/:termRef', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(await readableTerm(credentials, req.params.termRef));
  });

  router.put('/terms/:termRef', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await readableTerm(credentials, req.params.termRef);
    await authorizeTerm(credentials, glossaryTermUpdatePermission, current);
    const input = parseOrThrow(termInputSchema, req.body.term, 'term');

    const term = await audited(
      req,
      res,
      'term-update',
      { termId: current.id, baseRevisionId: req.body.baseRevisionId },
      () =>
        store.updateTerm(current.id, {
          input,
          baseRevisionId: req.body.baseRevisionId,
          authorRef: credentials.principal.userEntityRef,
        }),
    );
    if (term) {
      res.json(term);
    }
  });

  router.delete('/terms/:termRef', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await readableTerm(credentials, req.params.termRef);
    await authorizeTerm(credentials, glossaryTermDeletePermission, current);

    await audited(req, res, 'term-delete', { termId: current.id }, () =>
      store.deleteTerm(current.id),
    );
    res.status(204).end();
  });

  router.get('/terms/:termRef/revisions', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const term = await readableTerm(credentials, req.params.termRef);
    const { limit, offset } = req.query;
    res.json(
      await store.listRevisions(term.id, {
        limit: limit === undefined ? undefined : Number(limit),
        offset: offset === undefined ? undefined : Number(offset),
      }),
    );
  });

  router.get('/terms/:termRef/revisions/:revisionId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const term = await readableTerm(credentials, req.params.termRef);
    const revision = await store.getRevision(term.id, req.params.revisionId);
    if (!revision) {
      throw new NotFoundError(
        `Revision ${req.params.revisionId} of term '${req.params.termRef}' not found`,
      );
    }
    res.json(revision);
  });

  /** Whether the caller may read the term a change request belongs to. */
  async function canReadRequestTerm(
    credentials: BackstageCredentials,
    request: ChangeRequest,
  ): Promise<boolean> {
    if (!request.termId) {
      return true;
    }
    const [decision] = await permissions.authorize(
      [{ permission: glossaryTermReadPermission, resourceRef: request.termId }],
      { credentials },
    );
    return decision.result === AuthorizeResult.ALLOW;
  }

  /**
   * Finds a change request the caller may see. A request on a term the
   * caller may not read is reported as missing.
   */
  async function visibleChangeRequest(
    credentials: BackstageCredentials,
    id: string,
  ): Promise<ChangeRequest> {
    const request = await store.getChangeRequest(id);
    if (!request || !(await canReadRequestTerm(credentials, request))) {
      throw new NotFoundError(`Change request ${id} not found`);
    }
    return request;
  }

  /**
   * Throws unless the caller may review the request: not its author, and
   * allowed to review changes to its term, or to create terms if it is a
   * request for a new term.
   */
  async function assertCanReview(
    credentials: BackstageCredentials<BackstageUserPrincipal>,
    request: ChangeRequest,
  ) {
    if (request.authorRef === credentials.principal.userEntityRef) {
      throw new NotAllowedError('You cannot review your own change request');
    }
    if (request.termId) {
      const [decision] = await permissions.authorize(
        [
          {
            permission: glossaryChangeRequestReviewPermission,
            resourceRef: request.termId,
          },
        ],
        { credentials },
      );
      if (decision.result !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError(
          'Only an owner of the term or a glossary admin can review this request',
        );
      }
    } else if (!(await canCreateTerms(credentials))) {
      throw new NotAllowedError(
        'Only a glossary admin can review a request for a new term',
      );
    }
  }

  const changeRequestMeta = (request: ChangeRequest | undefined) =>
    request
      ? {
          changeRequestId: request.id,
          ...(request.termId ? { termId: request.termId } : {}),
        }
      : undefined;

  router.get('/change-requests', async (req, res) => {
    const reviewable = String(req.query.reviewable) === 'true';
    const credentials = reviewable
      ? await httpAuth.credentials(req, { allow: ['user'] })
      : await httpAuth.credentials(req);
    const { status, termId, limit, offset } = req.query;
    const authorRef =
      req.query.authorRef === undefined
        ? undefined
        : parseOrThrow(termOwnerRefSchema, req.query.authorRef, 'authorRef');

    let reviewableBy;
    if (reviewable) {
      const user = credentials as BackstageCredentials<BackstageUserPrincipal>;
      reviewableBy = {
        userEntityRef: user.principal.userEntityRef,
        termAccess: await termAccess(
          user,
          glossaryChangeRequestReviewPermission,
        ),
        newTerms: await canCreateTerms(user),
      };
    }

    const page = await store.listChangeRequests({
      status,
      termId: termId?.toLowerCase(),
      authorRef,
      readAccess: await termAccess(credentials, glossaryTermReadPermission),
      reviewableBy,
      limit: limit === undefined ? undefined : Number(limit),
      offset: offset === undefined ? undefined : Number(offset),
    });

    res.json(page);
  });

  router.post('/change-requests', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [decision] = await permissions.authorize(
      [{ permission: glossaryChangeRequestCreatePermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('You are not allowed to propose changes');
    }

    const { action, baseRevisionId, comment } = req.body;
    const proposed =
      req.body.proposed === undefined
        ? undefined
        : parseOrThrow(termInputSchema, req.body.proposed, 'proposed');
    const termId =
      req.body.termId === undefined
        ? undefined
        : (await readableTerm(credentials, req.body.termId)).id;

    const request = await audited(
      req,
      res,
      'change-request-propose',
      { action, ...(termId ? { termId } : {}) },
      () =>
        store.createChangeRequest({
          action,
          termId,
          proposed,
          baseRevisionId: baseRevisionId?.toLowerCase(),
          comment,
          authorRef: credentials.principal.userEntityRef,
        }),
      changeRequestMeta,
    );
    if (request) {
      res.status(201).json(request);
    }
  });

  router.get('/change-requests/:changeRequestId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    res.json(
      await visibleChangeRequest(
        credentials,
        req.params.changeRequestId.toLowerCase(),
      ),
    );
  });

  router.post('/change-requests/:changeRequestId/approve', async (req, res) => {
    const credentials = await httpAuth.credentials(req, {
      allow: ['user'],
    });
    const current = await visibleChangeRequest(
      credentials,
      req.params.changeRequestId.toLowerCase(),
    );
    await assertCanReview(credentials, current);

    const request = await audited(
      req,
      res,
      'change-request-approve',
      { changeRequestId: current.id, action: current.action },
      () =>
        store.approveChangeRequest(current.id, {
          reviewerRef: credentials.principal.userEntityRef,
          comment: req.body?.comment,
        }),
      changeRequestMeta,
    );
    if (request) {
      res.json(request);
    }
  });

  router.post('/change-requests/:changeRequestId/reject', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await visibleChangeRequest(
      credentials,
      req.params.changeRequestId.toLowerCase(),
    );
    await assertCanReview(credentials, current);

    const request = await audited(
      req,
      res,
      'change-request-reject',
      { changeRequestId: current.id, action: current.action },
      () =>
        store.rejectChangeRequest(current.id, {
          reviewerRef: credentials.principal.userEntityRef,
          comment: req.body.comment,
        }),
      changeRequestMeta,
    );
    if (request) {
      res.json(request);
    }
  });

  router.post(
    '/change-requests/:changeRequestId/withdraw',
    async (req, res) => {
      const credentials = await httpAuth.credentials(req, {
        allow: ['user'],
      });
      const current = await visibleChangeRequest(
        credentials,
        req.params.changeRequestId.toLowerCase(),
      );

      const request = await audited(
        req,
        res,
        'change-request-withdraw',
        { changeRequestId: current.id, action: current.action },
        () =>
          store.withdrawChangeRequest(current.id, {
            authorRef: credentials.principal.userEntityRef,
          }),
        changeRequestMeta,
      );
      if (request) {
        res.json(request);
      }
    },
  );

  return router;
}
