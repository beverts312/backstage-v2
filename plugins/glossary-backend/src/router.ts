import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  GlossaryTerm,
  glossaryTermCreatePermission,
  glossaryTermDeletePermission,
  glossaryTermReadPermission,
  glossaryTermUpdatePermission,
  termInputSchema,
  termOwnerRefSchema,
} from '@internal/backstage-plugin-glossary-common';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import express from 'express';
import { z } from 'zod';
import { GlossaryStore, TermNameConflictError } from './database/GlossaryStore';
import { createOpenApiRouter } from './schema/openapi';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RouterOptions {
  store: GlossaryStore;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  auditor: AuditorService;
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
  const { store, httpAuth, permissions, auditor } = options;
  const router = await createOpenApiRouter();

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
   * is answered with 409 and the conflicting term.
   */
  async function audited<T>(
    req: express.Request,
    res: express.Response,
    eventId: string,
    meta: Record<string, string>,
    fn: () => Promise<T>,
  ): Promise<T | undefined> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const result = await fn();
      const termId = (result as { id?: string } | undefined)?.id;
      await event.success(termId ? { meta: { termId } } : undefined);
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      if (error instanceof TermNameConflictError) {
        res.status(409).json({
          error: { name: error.name, message: error.message },
          request: { method: req.method, url: req.originalUrl },
          response: { statusCode: 409 },
          conflictingTerm: error.conflictingTerm,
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

    const page = await store.listTerms({
      q,
      letter,
      ownerRef,
      limit: limit === undefined ? undefined : Number(limit),
      offset: offset === undefined ? undefined : Number(offset),
    });

    // Until conditional decisions are supported, read access is checked per
    // term on the page. Denied terms are left out and taken off the total.
    const decisions =
      page.items.length > 0
        ? await permissions.authorize(
            page.items.map(term => ({
              permission: glossaryTermReadPermission,
              resourceRef: term.id,
            })),
            { credentials },
          )
        : [];
    const items = page.items.filter(
      (_, index) => decisions[index].result === AuthorizeResult.ALLOW,
    );
    res.json({
      items,
      totalCount: page.totalCount - (page.items.length - items.length),
    });
  });

  router.post('/terms', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [decision] = await permissions.authorize(
      [{ permission: glossaryTermCreatePermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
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

  return router;
}
