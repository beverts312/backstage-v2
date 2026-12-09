import {
  AuditorService,
  BackstageCredentials,
  BackstageUserPrincipal,
  HttpAuthService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import {
  EMPTY_PAGE_CONTENT,
  MAX_SLUG_LENGTH,
  Page,
  PageWithContent,
  createPageRequestSchema,
  listPagesQuerySchema,
  putPageGrantsRequestSchema,
  pagesPageCreatePermission,
  pagesPageDeletePermission,
  pagesPageManageAccessPermission,
  pagesPagePublishPermission,
  pagesPageReadPermission,
  pagesPageUpdatePermission,
  revisionMessageSchema,
  savePageContentRequestSchema,
  slugify,
  updatePageRequestSchema,
} from '@beverts312/backstage-plugin-pages-common';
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
import { PagesStore } from './database/PagesStore';
import { EntityOwners } from './entityOwners';
import {
  PageAccess,
  PageFilter,
  PageResource,
  bothAccess,
  eitherAccess,
} from './permissions';
import { createOpenApiRouter } from './schema/openapi';

/** How many numbered slugs to try before giving up on a derived slug. */
const MAX_SLUG_ATTEMPTS = 100;

type PagePermission = ResourcePermission<'pages-page'>;

export interface RouterOptions {
  store: PagesStore;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
  auditor: AuditorService;
  userInfo: UserInfoService;
  entityOwners: EntityOwners;
  /** The registered rules for pages, to turn conditions into SQL. */
  pageRuleset: PermissionRuleset<PageResource, PageFilter, 'pages-page'>;
  /**
   * Groups in `pages.admins`, whose members may attach pages to entities
   * they do not own.
   */
  admins: string[];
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

/** List cursors are opaque to clients; they wrap a store offset. */
function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset })).toString('base64url');
}

function decodeCursor(cursor: string | undefined): number {
  if (cursor === undefined) {
    return 0;
  }
  try {
    const { offset } = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (Number.isSafeInteger(offset) && offset >= 0) {
      return offset;
    }
  } catch {
    // Reported below.
  }
  throw new InputError('Invalid request: cursor is not valid');
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const {
    store,
    httpAuth,
    permissions,
    auditor,
    userInfo,
    entityOwners,
    pageRuleset,
  } = options;
  const admins = options.admins.map(ref => ref.toLowerCase());
  const router = await createOpenApiRouter({
    middleware: [express.json()],
  });
  const toPageFilter = createConditionTransformer(pageRuleset);

  /** Which pages the caller has a page permission on, as a SQL filter. */
  async function pageAccess(
    credentials: BackstageCredentials,
    permission: PagePermission,
  ): Promise<PageAccess> {
    const [decision] = await permissions.authorizeConditional(
      [{ permission }],
      { credentials },
    );
    if (decision.result === AuthorizeResult.CONDITIONAL) {
      return toPageFilter(decision.conditions);
    }
    return decision.result === AuthorizeResult.ALLOW ? 'all' : 'none';
  }

  /** Decides a page permission for each of the given pages. */
  async function allowed(
    credentials: BackstageCredentials,
    permission: PagePermission,
    pages: Page[],
  ): Promise<boolean[]> {
    if (pages.length === 0) {
      return [];
    }
    const decisions = await permissions.authorize(
      pages.map(page => ({ permission, resourceRef: page.id })),
      { credentials },
    );
    return decisions.map(d => d.result === AuthorizeResult.ALLOW);
  }

  /** For each page, whether the caller may read and whether they may edit it. */
  async function access(credentials: BackstageCredentials, pages: Page[]) {
    const [read, edit] = await Promise.all([
      allowed(credentials, pagesPageReadPermission, pages),
      allowed(credentials, pagesPageUpdatePermission, pages),
    ]);
    return pages.map((page, i) => ({
      // A page that was never published is only visible to its editors.
      visible: read[i] && (edit[i] || page.publishedRevisionId !== null),
      canEdit: read[i] && edit[i],
    }));
  }

  /**
   * Finds a page the caller may see, and whether they may edit it. A page
   * the caller may not see is reported as missing.
   */
  async function visiblePage(
    credentials: BackstageCredentials,
    pageId: string,
  ): Promise<{ page: Page; canEdit: boolean }> {
    const page = await store.getPage(pageId.toLowerCase());
    if (page) {
      const [{ visible, canEdit }] = await access(credentials, [page]);
      if (visible) {
        return { page, canEdit };
      }
    }
    throw new NotFoundError(`Page ${pageId} not found`);
  }

  /** Allows a page permission, or throws. */
  async function authorizePage(
    credentials: BackstageCredentials,
    permission: PagePermission,
    page: Page,
  ) {
    const [allow] = await allowed(credentials, permission, [page]);
    if (!allow) {
      throw new NotAllowedError(
        `You are not allowed to ${permission.name.replace(
          'pages.page.',
          '',
        )} this page`,
      );
    }
  }

  /**
   * Finds a page the caller may see and holds `permission` on. A page the
   * caller may not see is reported as missing.
   */
  async function pageFor(
    credentials: BackstageCredentials,
    permission: PagePermission,
    pageId: string,
  ): Promise<Page> {
    const { page, canEdit } = await visiblePage(credentials, pageId);
    if (permission === pagesPageUpdatePermission) {
      if (!canEdit) {
        throw new NotAllowedError('You are not allowed to edit this page');
      }
    } else {
      await authorizePage(credentials, permission, page);
    }
    return page;
  }

  /**
   * The page with the revision the caller should see: the latest one for
   * editors, otherwise the published one.
   */
  async function withContent(
    page: Page,
    canEdit: boolean,
  ): Promise<PageWithContent> {
    const revisionId = canEdit
      ? page.latestRevisionId
      : page.publishedRevisionId;
    const revision = revisionId
      ? await store.getRevision(page.id, revisionId)
      : undefined;
    if (!revision) {
      throw new NotFoundError(`Page ${page.id} not found`);
    }
    return {
      page,
      revision,
      isDraft: revision.id !== page.publishedRevisionId,
    };
  }

  /**
   * Throws unless the user may attach a page to the entity: they own it, or
   * are in `pages.admins`. Returns the entity's owners.
   */
  async function assertCanAttach(
    credentials: BackstageCredentials<BackstageUserPrincipal>,
    entityRef: string,
  ): Promise<string[]> {
    const owners = await entityOwners.lookup(entityRef);
    if (!owners) {
      throw new InputError(
        `Invalid request: entity ${entityRef} is not in the catalog`,
      );
    }
    const { ownershipEntityRefs } = await userInfo.getUserInfo(credentials);
    const claims = ownershipEntityRefs.map(ref => ref.toLowerCase());
    if (!claims.some(ref => owners.includes(ref) || admins.includes(ref))) {
      throw new NotAllowedError(
        `Only owners of ${entityRef} may attach pages to it`,
      );
    }
    return owners;
  }

  /** Derives a slug from the title that is not yet used under the parent. */
  async function uniqueSlug(title: string, parentId: string | null) {
    const base = slugify(title);
    for (let n = 1; n <= MAX_SLUG_ATTEMPTS; n++) {
      const suffix = n === 1 ? '' : `-${n}`;
      const slug =
        base.slice(0, MAX_SLUG_LENGTH - suffix.length).replace(/-+$/, '') +
        suffix;
      if (!(await store.getPageBySlug(parentId, slug))) {
        return slug;
      }
    }
    throw new InputError(
      'Invalid request: could not derive a free slug from the title; set one',
    );
  }

  /** Runs a write, recording an audit event for it. */
  async function audited<T>(
    req: express.Request,
    eventId: string,
    meta: Record<string, string>,
    fn: () => Promise<T>,
    successMeta?: (result: T) => Record<string, string>,
  ): Promise<T> {
    const event = await auditor.createEvent({
      eventId,
      severityLevel: 'medium',
      request: req,
      meta,
    });
    try {
      const result = await fn();
      await event.success(
        successMeta ? { meta: successMeta(result) } : undefined,
      );
      return result;
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/pages', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const query = parseOrThrow(listPagesQuerySchema, req.query);
    const filters = {
      parentId: query.parentId === 'root' ? null : query.parentId,
      entityRef: query.entityRef,
      status: query.status,
    };

    const [read, edit] = await Promise.all([
      pageAccess(credentials, pagesPageReadPermission),
      pageAccess(credentials, pagesPageUpdatePermission),
    ]);
    // A page that was never published is only visible to its editors.
    const visible = bothAccess(read, eitherAccess(edit, { rule: 'published' }));

    // One extra page tells whether there is a next page.
    const offset = decodeCursor(query.cursor);
    const rows = await store.listPages({
      ...filters,
      access: visible,
      limit: query.limit + 1,
      offset,
    });
    const items = rows.slice(0, query.limit);
    res.json({
      items,
      ...(rows.length > query.limit
        ? { nextCursor: encodeCursor(offset + query.limit) }
        : {}),
    });
  });

  router.post('/pages', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const [decision] = await permissions.authorize(
      [{ permission: pagesPageCreatePermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('You are not allowed to create pages');
    }
    const input = parseOrThrow(createPageRequestSchema, req.body);
    const userRef = credentials.principal.userEntityRef;

    const parentId = input.parentId
      ? (await visiblePage(credentials, input.parentId)).page.id
      : null;
    const entityOwnerRefs = input.entityRef
      ? await assertCanAttach(credentials, input.entityRef)
      : [];
    const slug = input.slug ?? (await uniqueSlug(input.title, parentId));

    const page = await audited(
      req,
      'page-create',
      { title: input.title, slug },
      () =>
        store.createPage({
          title: input.title,
          slug,
          parentId,
          entityRef: input.entityRef ?? null,
          ownerRef: input.ownerRef ?? userRef,
          visibility: input.visibility,
          content: input.content ?? EMPTY_PAGE_CONTENT,
          createdBy: userRef,
        }),
      created => ({ pageId: created.id }),
    );
    if (entityOwnerRefs.length > 0) {
      await store.setEntityOwnerRefs(page.id, entityOwnerRefs);
    }
    res.status(201).json(await withContent(page, true));
  });

  router.get('/pages/:pageId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { page, canEdit } = await visiblePage(credentials, req.params.pageId);
    res.json(await withContent(page, canEdit));
  });

  router.patch('/pages/:pageId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await pageFor(
      credentials,
      pagesPageUpdatePermission,
      req.params.pageId,
    );
    const input = parseOrThrow(updatePageRequestSchema, req.body);
    if (input.ownerRef !== undefined || input.visibility !== undefined) {
      await authorizePage(
        credentials,
        pagesPageManageAccessPermission,
        current,
      );
    }
    const parentId = input.parentId
      ? (await visiblePage(credentials, input.parentId)).page.id
      : input.parentId;

    const page = await audited(
      req,
      'page-update',
      {
        pageId: current.id,
        fields: Object.keys(input)
          .filter(key => input[key as keyof typeof input] !== undefined)
          .join(','),
      },
      () => store.updatePage(current.id, { ...input, parentId }),
    );
    res.json(page);
  });

  router.delete('/pages/:pageId', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const page = await pageFor(
      credentials,
      pagesPageDeletePermission,
      req.params.pageId,
    );
    await audited(req, 'page-delete', { pageId: page.id }, () =>
      store.deletePage(page.id),
    );
    res.status(204).end();
  });

  router.put('/pages/:pageId/content', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await pageFor(
      credentials,
      pagesPageUpdatePermission,
      req.params.pageId,
    );
    const input = parseOrThrow(savePageContentRequestSchema, req.body);
    const baseRevisionId = input.baseRevisionId.toLowerCase();

    const revision = await audited(
      req,
      'page-update',
      { pageId: current.id, baseRevisionId, fields: 'content' },
      () =>
        store.appendRevision(current.id, {
          title: input.title ?? current.title,
          content: input.content,
          message: input.message,
          authorRef: credentials.principal.userEntityRef,
          baseRevisionId,
        }),
      saved => ({ revisionId: saved.id }),
    );
    const page = (await store.getPage(current.id))!;
    res.json({
      page,
      revision,
      isDraft: revision.id !== page.publishedRevisionId,
    });
  });

  router.post('/pages/:pageId/publish', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await pageFor(
      credentials,
      pagesPagePublishPermission,
      req.params.pageId,
    );
    const revisionId =
      (req.body?.revisionId as string | undefined)?.toLowerCase() ??
      current.latestRevisionId;

    const page = await audited(
      req,
      'page-publish',
      { pageId: current.id, revisionId },
      () => store.setPublishedRevision(current.id, revisionId),
    );
    res.json(page);
  });

  router.post('/pages/:pageId/unpublish', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const current = await pageFor(
      credentials,
      pagesPagePublishPermission,
      req.params.pageId,
    );
    const page = await audited(
      req,
      'page-unpublish',
      { pageId: current.id },
      () => store.setPublishedRevision(current.id, null),
    );
    res.json(page);
  });

  router.get('/pages/:pageId/revisions', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const page = await pageFor(
      credentials,
      pagesPageUpdatePermission,
      req.params.pageId,
    );
    const { limit, offset } = req.query;
    res.json({
      items: await store.listRevisions(page.id, {
        limit: limit === undefined ? undefined : Number(limit),
        offset: offset === undefined ? undefined : Number(offset),
      }),
    });
  });

  /** Finds a revision of a page the caller may edit. */
  async function editableRevision(
    credentials: BackstageCredentials,
    pageId: string,
    revisionId: string,
  ) {
    const page = await pageFor(credentials, pagesPageUpdatePermission, pageId);
    const revision = await store.getRevision(page.id, revisionId.toLowerCase());
    if (!revision) {
      throw new NotFoundError(
        `Revision ${revisionId} of page ${pageId} not found`,
      );
    }
    return { page, revision };
  }

  router.get('/pages/:pageId/revisions/:revisionId', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const { revision } = await editableRevision(
      credentials,
      req.params.pageId,
      req.params.revisionId,
    );
    res.json(revision);
  });

  router.post(
    '/pages/:pageId/revisions/:revisionId/restore',
    async (req, res) => {
      const credentials = await httpAuth.credentials(req, { allow: ['user'] });
      const { page: current, revision: source } = await editableRevision(
        credentials,
        req.params.pageId,
        req.params.revisionId,
      );
      const message =
        req.body?.message === undefined
          ? undefined
          : parseOrThrow(revisionMessageSchema, req.body.message, 'message');

      const revision = await audited(
        req,
        'page-restore',
        { pageId: current.id, restoredRevisionId: source.id },
        () =>
          store.appendRevision(current.id, {
            title: source.title,
            content: source.content,
            message: message || `Restored revision ${source.id}`,
            authorRef: credentials.principal.userEntityRef,
          }),
        restored => ({ revisionId: restored.id }),
      );
      const page = (await store.getPage(current.id))!;
      res.json({
        page,
        revision,
        isDraft: revision.id !== page.publishedRevisionId,
      });
    },
  );

  router.get('/pages/:pageId/grants', async (req, res) => {
    const credentials = await httpAuth.credentials(req);
    const page = await pageFor(
      credentials,
      pagesPageManageAccessPermission,
      req.params.pageId,
    );
    res.json({ grants: await store.getGrants(page.id) });
  });

  router.put('/pages/:pageId/grants', async (req, res) => {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const page = await pageFor(
      credentials,
      pagesPageManageAccessPermission,
      req.params.pageId,
    );
    const { grants } = parseOrThrow(putPageGrantsRequestSchema, req.body);

    const saved = await audited(
      req,
      'page-grants-update',
      { pageId: page.id, grants: String(grants.length) },
      () => store.setGrants(page.id, grants),
    );
    res.json({ grants: saved });
  });

  return router;
}
