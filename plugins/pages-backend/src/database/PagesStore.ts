import { isDatabaseConflictError } from '@backstage/backend-plugin-api';
import { ConflictError, NotFoundError } from '@backstage/errors';
import {
  Page,
  PageAsset,
  PageContent,
  PageGrant,
  PageRevision,
  PageRevisionSummary,
  PageStatus,
  PageVisibility,
  contentToText,
} from '@beverts312/backstage-plugin-pages-common';
import { randomUUID } from 'node:crypto';
import { Knex } from 'knex';
import { PageAccess, PageResource } from '../permissions';
import { applyPageAccess } from './pageAccess';

const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 1000;

/** Options for creating a page together with its first revision. */
export interface CreatePageOptions {
  title: string;
  slug: string;
  parentId?: string | null;
  entityRef?: string | null;
  ownerRef: string;
  visibility: PageVisibility;
  content: PageContent;
  labels?: string[];
  createdBy: string;
  /** Message for the first revision. */
  message?: string | null;
}

/** Filters for listing pages. Unset filters match every page. */
export interface ListPagesOptions {
  /** `null` lists top-level pages only. */
  parentId?: string | null;
  entityRef?: string;
  status?: PageStatus;
  /** Only pages with these labels. */
  labels?: string[];
  /** Whether pages need any or all of `labels`. Defaults to `any`. */
  match?: 'any' | 'all';
  /** `title` by default, or `published`: newest published first. */
  sort?: 'title' | 'published';
  /** Only pages the access allows. Defaults to all pages. */
  access?: PageAccess;
  limit?: number;
  offset?: number;
}

/** Metadata fields to update on a page. Unset fields are left unchanged. */
export interface UpdatePageOptions {
  title?: string;
  slug?: string;
  /** `null` moves the page to the top level. */
  parentId?: string | null;
  ownerRef?: string;
  visibility?: PageVisibility;
  /** Replaces the page's labels. */
  labels?: string[];
}

/** Options for appending a revision to a page. */
export interface AppendRevisionOptions {
  title: string;
  content: PageContent;
  authorRef: string;
  message?: string | null;
  /**
   * If set, the revision is only appended while this is still the page's
   * latest revision; otherwise a ConflictError is thrown.
   */
  baseRevisionId?: string;
}

/** Metadata of an asset to record against a page. */
export interface CreateAssetOptions {
  pageId: string;
  filename: string;
  mimeType: string;
  size: number;
  createdBy: string;
}

/** Pagination options for listing revisions. */
export interface ListRevisionsOptions {
  limit?: number;
  offset?: number;
}

/**
 * Persistence for pages and their revisions. Soft-deleted pages are treated
 * as missing by every method.
 */
export interface PagesStore {
  createPage(options: CreatePageOptions): Promise<Page>;
  getPage(id: string): Promise<Page | undefined>;
  getPageBySlug(
    parentId: string | null,
    slug: string,
  ): Promise<Page | undefined>;
  listPages(options?: ListPagesOptions): Promise<Page[]>;
  updatePage(id: string, options: UpdatePageOptions): Promise<Page>;
  /** The distinct labels on the live pages the access allows. */
  listLabelsInUse(access?: PageAccess): Promise<string[]>;
  appendRevision(
    pageId: string,
    options: AppendRevisionOptions,
  ): Promise<PageRevision>;
  /** Publishes the given revision, or unpublishes the page with `null`. */
  setPublishedRevision(
    pageId: string,
    revisionId: string | null,
  ): Promise<Page>;
  /** Soft-deletes a page. Fails if the page has live child pages. */
  deletePage(id: string): Promise<void>;
  /** Lists a page's revisions, newest first. */
  listRevisions(
    pageId: string,
    options?: ListRevisionsOptions,
  ): Promise<PageRevisionSummary[]>;
  getRevision(
    pageId: string,
    revisionId: string,
  ): Promise<PageRevision | undefined>;
  getEntityOwnerRefs(pageId: string): Promise<string[]>;
  /** Replaces the denormalised owners of the page's catalog entity. */
  setEntityOwnerRefs(pageId: string, ownerRefs: string[]): Promise<void>;
  /** The live pages attached to a catalog entity, with their entity. */
  listEntityPages(): Promise<Array<{ pageId: string; entityRef: string }>>;
  /** A page's grants, sorted by principal. */
  getGrants(pageId: string): Promise<PageGrant[]>;
  /** Replaces a page's grants. */
  setGrants(pageId: string, grants: PageGrant[]): Promise<PageGrant[]>;
  /** Live pages with their grants and entity owners, for permission rules. */
  getPageResources(ids: string[]): Promise<PageResource[]>;
  /** Records an asset's metadata; its bytes are kept by an AssetStorage. */
  createAsset(options: CreateAssetOptions): Promise<PageAsset>;
  /** An asset's metadata, if it belongs to a live page. */
  getAsset(id: string): Promise<PageAsset | undefined>;
  /** Removes an asset's metadata, and any bytes kept with it. */
  deleteAsset(id: string): Promise<void>;
}

type PageRow = {
  id: string;
  slug: string;
  title: string;
  parent_id: string | null;
  entity_ref: string | null;
  owner_ref: string;
  visibility: PageVisibility;
  status: PageStatus;
  latest_revision_id: string | null;
  published_revision_id: string | null;
  published_at: Date | string | number | null;
  created_by: string;
  created_at: Date | string | number;
  updated_at: Date | string | number;
  deleted_at: Date | string | number | null;
};

type RevisionRow = {
  id: string;
  page_id: string;
  title: string;
  content: string;
  content_text: string;
  author_ref: string;
  message: string | null;
  created_at: Date | string | number;
};

type AssetRow = {
  id: string;
  page_id: string;
  filename: string;
  mime: string;
  size: number | string;
  storage_key: string | null;
  data: Buffer | null;
  created_by: string;
  created_at: Date | string | number;
};

const ASSET_COLUMNS = [
  'page_assets.id',
  'page_assets.page_id',
  'page_assets.filename',
  'page_assets.mime',
  'page_assets.size',
  'page_assets.created_by',
  'page_assets.created_at',
] as const;

const REVISION_SUMMARY_COLUMNS = [
  'id',
  'page_id',
  'title',
  'author_ref',
  'message',
  'created_at',
] as const;

function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value);
}

function toIso(value: Date | string | number): string {
  return toDate(value).toISOString();
}

function toPage(row: PageRow, labels: string[] = []): Page {
  if (!row.latest_revision_id) {
    throw new Error(`Page ${row.id} has no revision`);
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    parentId: row.parent_id,
    entityRef: row.entity_ref,
    ownerRef: row.owner_ref,
    visibility: row.visibility,
    status: row.status,
    labels,
    latestRevisionId: row.latest_revision_id,
    publishedRevisionId: row.published_revision_id,
    publishedAt: row.published_at ? toIso(row.published_at) : null,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toRevisionSummary(
  row: Omit<RevisionRow, 'content' | 'content_text'>,
): PageRevisionSummary {
  return {
    id: row.id,
    pageId: row.page_id,
    title: row.title,
    authorRef: row.author_ref,
    message: row.message,
    createdAt: toIso(row.created_at),
  };
}

function toRevision(row: RevisionRow): PageRevision {
  return {
    ...toRevisionSummary(row),
    content: JSON.parse(row.content) as PageContent,
  };
}

function toAsset(row: Omit<AssetRow, 'data' | 'storage_key'>): PageAsset {
  return {
    id: row.id,
    pageId: row.page_id,
    filename: row.filename,
    mimeType: row.mime,
    // Postgres returns bigint columns as strings.
    size: Number(row.size),
    createdBy: row.created_by,
    createdAt: toIso(row.created_at),
  };
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined) {
    return DEFAULT_LIST_LIMIT;
  }
  return Math.max(0, Math.min(Math.floor(limit), MAX_LIST_LIMIT));
}

function slugConflict(slug: string): ConflictError {
  return new ConflictError(
    `A page with slug '${slug}' already exists under the same parent`,
  );
}

/** A {@link PagesStore} backed by the plugin's Knex database. */
export class DatabasePagesStore implements PagesStore {
  static async create(options: { knex: Knex }): Promise<DatabasePagesStore> {
    return new DatabasePagesStore(options.knex);
  }

  private constructor(private readonly knex: Knex) {}

  async createPage(options: CreatePageOptions): Promise<Page> {
    const pageId = randomUUID();
    const revisionId = randomUUID();
    const now = new Date();
    const parentId = options.parentId ?? null;

    try {
      await this.knex.transaction(async tx => {
        if (parentId) {
          await this.requireLivePage(tx, parentId, 'Parent page');
        }
        await tx<PageRow>('pages').insert({
          id: pageId,
          slug: options.slug,
          title: options.title,
          parent_id: parentId,
          entity_ref: options.entityRef ?? null,
          owner_ref: options.ownerRef,
          visibility: options.visibility,
          status: 'draft',
          latest_revision_id: null,
          published_revision_id: null,
          published_at: null,
          created_by: options.createdBy,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        });
        await tx<RevisionRow>('page_revisions').insert(
          this.revisionRow(pageId, revisionId, now, {
            title: options.title,
            content: options.content,
            authorRef: options.createdBy,
            message: options.message,
          }),
        );
        await tx<PageRow>('pages')
          .where({ id: pageId })
          .update({ latest_revision_id: revisionId });
        await this.writeLabels(tx, pageId, options.labels ?? []);
      });
    } catch (error) {
      if (isDatabaseConflictError(error)) {
        throw slugConflict(options.slug);
      }
      throw error;
    }

    return (await this.getPage(pageId))!;
  }

  async getPage(id: string): Promise<Page | undefined> {
    const row = await this.livePages(this.knex).where({ id }).first();
    return row ? (await this.withLabels(this.knex, [row]))[0] : undefined;
  }

  async getPageBySlug(
    parentId: string | null,
    slug: string,
  ): Promise<Page | undefined> {
    const query = this.livePages(this.knex).where({ slug });
    if (parentId === null) {
      query.whereNull('parent_id');
    } else {
      query.where({ parent_id: parentId });
    }
    const row = await query.first();
    return row ? (await this.withLabels(this.knex, [row]))[0] : undefined;
  }

  async listPages(options: ListPagesOptions = {}): Promise<Page[]> {
    const query = this.livePages(this.knex);
    if (options.parentId === null) {
      query.whereNull('parent_id');
    } else if (options.parentId !== undefined) {
      query.where({ parent_id: options.parentId });
    }
    if (options.entityRef !== undefined) {
      query.where({ entity_ref: options.entityRef });
    }
    if (options.status !== undefined) {
      query.where({ status: options.status });
    }
    if (options.labels?.length) {
      // Any: one label matches. All: every label matches.
      const matches = (sub: Knex.QueryBuilder, labels: string[]) =>
        sub
          .select('pl.page_id')
          .from('page_labels as pl')
          .whereRaw('?? = ??', ['pl.page_id', 'pages.id'])
          .whereIn('pl.label', labels);
      if (options.match === 'all') {
        for (const label of new Set(options.labels)) {
          query.whereExists(sub => matches(sub, [label]));
        }
      } else {
        query.whereExists(sub => matches(sub, options.labels!));
      }
    }
    if (options.access !== undefined) {
      applyPageAccess(query, options.access, 'pages');
    }
    if (options.sort === 'published') {
      // Unpublished pages last, which `nulls: 'last'` does not do on SQLite.
      query
        .orderByRaw('pages.published_at is null')
        .orderBy('published_at', 'desc')
        .orderBy('id', 'asc');
    } else {
      query.orderBy([
        { column: 'title', order: 'asc' },
        { column: 'id', order: 'asc' },
      ]);
    }
    const rows = await query
      .limit(clampLimit(options.limit))
      .offset(Math.max(0, options.offset ?? 0));
    return this.withLabels(this.knex, rows);
  }

  async updatePage(id: string, options: UpdatePageOptions): Promise<Page> {
    try {
      await this.knex.transaction(async tx => {
        await this.requireLivePage(tx, id, 'Page');

        const update: Partial<PageRow> = { updated_at: new Date() };
        if (options.title !== undefined) update.title = options.title;
        if (options.slug !== undefined) update.slug = options.slug;
        if (options.ownerRef !== undefined) update.owner_ref = options.ownerRef;
        if (options.visibility !== undefined) {
          update.visibility = options.visibility;
        }
        if (options.parentId !== undefined) {
          if (options.parentId !== null) {
            await this.assertNoCycle(tx, id, options.parentId);
          }
          update.parent_id = options.parentId;
        }

        await tx<PageRow>('pages').where({ id }).update(update);
        if (options.labels !== undefined) {
          await this.writeLabels(tx, id, options.labels);
        }
      });
    } catch (error) {
      if (isDatabaseConflictError(error)) {
        const slug =
          options.slug ?? (await this.getPage(id))?.slug ?? '(unknown)';
        throw slugConflict(slug);
      }
      throw error;
    }

    return (await this.getPage(id))!;
  }

  async appendRevision(
    pageId: string,
    options: AppendRevisionOptions,
  ): Promise<PageRevision> {
    const revisionId = randomUUID();
    const row = await this.knex.transaction(async tx => {
      const page = await this.requireLivePage(tx, pageId, 'Page');
      const conflict = () =>
        new ConflictError(
          `Page ${pageId} has changed since revision ${options.baseRevisionId}`,
        );
      if (
        options.baseRevisionId !== undefined &&
        page.latest_revision_id !== options.baseRevisionId
      ) {
        throw conflict();
      }

      // Keep revision timestamps strictly increasing per page, so that
      // ordering by created_at is stable even within one millisecond.
      let createdAt = new Date();
      const latest = await tx<RevisionRow>('page_revisions')
        .where({ page_id: pageId })
        .max({ created_at: 'created_at' })
        .first();
      if (latest?.created_at) {
        const previous = toDate(latest.created_at).getTime();
        if (createdAt.getTime() <= previous) {
          createdAt = new Date(previous + 1);
        }
      }

      const revision = this.revisionRow(pageId, revisionId, createdAt, options);
      await tx<RevisionRow>('page_revisions').insert(revision);
      // Re-check the base revision in the update itself, so that two
      // concurrent saves from the same base cannot both succeed.
      const updated = await tx<PageRow>('pages')
        .where({ id: page.id, latest_revision_id: page.latest_revision_id })
        .update({
          title: options.title,
          latest_revision_id: revisionId,
          updated_at: createdAt,
        });
      if (updated === 0) {
        throw conflict();
      }
      return revision;
    });
    return toRevision(row);
  }

  async setPublishedRevision(
    pageId: string,
    revisionId: string | null,
  ): Promise<Page> {
    await this.knex.transaction(async tx => {
      await this.requireLivePage(tx, pageId, 'Page');
      if (revisionId !== null) {
        const revision = await tx<RevisionRow>('page_revisions')
          .where({ id: revisionId, page_id: pageId })
          .first('id');
        if (!revision) {
          throw new NotFoundError(
            `Revision ${revisionId} not found for page ${pageId}`,
          );
        }
      }
      await tx<PageRow>('pages')
        .where({ id: pageId })
        .update({
          published_revision_id: revisionId,
          published_at: revisionId === null ? null : new Date(),
          status: revisionId === null ? 'draft' : 'published',
          updated_at: new Date(),
        });
    });
    return (await this.getPage(pageId))!;
  }

  async deletePage(id: string): Promise<void> {
    await this.knex.transaction(async tx => {
      await this.requireLivePage(tx, id, 'Page');
      const child = await this.livePages(tx)
        .where({ parent_id: id })
        .first('id');
      if (child) {
        throw new ConflictError(
          `Page ${id} has child pages; delete or move them first`,
        );
      }
      const now = new Date();
      await tx<PageRow>('pages')
        .where({ id })
        .update({ deleted_at: now, updated_at: now });
    });
  }

  async listRevisions(
    pageId: string,
    options: ListRevisionsOptions = {},
  ): Promise<PageRevisionSummary[]> {
    await this.requireLivePage(this.knex, pageId, 'Page');
    const rows = await this.knex<RevisionRow>('page_revisions')
      .where({ page_id: pageId })
      .select(...REVISION_SUMMARY_COLUMNS)
      .orderBy([
        { column: 'created_at', order: 'desc' },
        { column: 'id', order: 'desc' },
      ])
      .limit(clampLimit(options.limit))
      .offset(Math.max(0, options.offset ?? 0));
    return rows.map(toRevisionSummary);
  }

  async getRevision(
    pageId: string,
    revisionId: string,
  ): Promise<PageRevision | undefined> {
    const page = await this.getPage(pageId);
    if (!page) {
      return undefined;
    }
    const row = await this.knex<RevisionRow>('page_revisions')
      .where({ id: revisionId, page_id: pageId })
      .first();
    return row ? toRevision(row) : undefined;
  }

  async getEntityOwnerRefs(pageId: string): Promise<string[]> {
    const rows = await this.knex('page_entity_owners')
      .where({ page_id: pageId })
      .orderBy('owner_ref')
      .select('owner_ref');
    return rows.map(row => row.owner_ref);
  }

  async setEntityOwnerRefs(pageId: string, ownerRefs: string[]): Promise<void> {
    const unique = [...new Set(ownerRefs)];
    await this.knex.transaction(async tx => {
      await this.requireLivePage(tx, pageId, 'Page');
      await tx('page_entity_owners').where({ page_id: pageId }).delete();
      if (unique.length > 0) {
        await tx('page_entity_owners').insert(
          unique.map(ownerRef => ({ page_id: pageId, owner_ref: ownerRef })),
        );
      }
    });
  }

  async listEntityPages(): Promise<
    Array<{ pageId: string; entityRef: string }>
  > {
    const rows = await this.livePages(this.knex)
      .whereNotNull('entity_ref')
      .orderBy('id')
      .select('id', 'entity_ref');
    return rows.map(row => ({ pageId: row.id, entityRef: row.entity_ref! }));
  }

  async getGrants(pageId: string): Promise<PageGrant[]> {
    await this.requireLivePage(this.knex, pageId, 'Page');
    return this.grantsOf(this.knex, pageId);
  }

  async setGrants(pageId: string, grants: PageGrant[]): Promise<PageGrant[]> {
    return this.knex.transaction(async tx => {
      await this.requireLivePage(tx, pageId, 'Page');
      await tx('page_grants').where({ page_id: pageId }).delete();
      if (grants.length > 0) {
        await tx('page_grants').insert(
          grants.map(grant => ({
            page_id: pageId,
            principal_ref: grant.principalRef,
            role: grant.role,
          })),
        );
      }
      return this.grantsOf(tx, pageId);
    });
  }

  async getPageResources(ids: string[]): Promise<PageResource[]> {
    if (ids.length === 0) {
      return [];
    }
    const pages = await this.withLabels(
      this.knex,
      await this.livePages(this.knex).whereIn('id', ids),
    );
    const live = pages.map(page => page.id);
    const [grants, owners] = await Promise.all([
      this.knex('page_grants')
        .whereIn('page_id', live)
        .orderBy(['page_id', 'principal_ref']),
      this.knex('page_entity_owners')
        .whereIn('page_id', live)
        .orderBy(['page_id', 'owner_ref']),
    ]);
    return pages.map(page => ({
      ...page,
      grants: grants
        .filter(row => row.page_id === page.id)
        .map(row => ({ principalRef: row.principal_ref, role: row.role })),
      entityOwnerRefs: owners
        .filter(row => row.page_id === page.id)
        .map(row => row.owner_ref),
    }));
  }

  async createAsset(options: CreateAssetOptions): Promise<PageAsset> {
    const id = randomUUID();
    await this.knex.transaction(async tx => {
      await this.requireLivePage(tx, options.pageId, 'Page');
      await tx<AssetRow>('page_assets').insert({
        id,
        page_id: options.pageId,
        filename: options.filename,
        mime: options.mimeType,
        size: options.size,
        storage_key: null,
        data: null,
        created_by: options.createdBy,
        created_at: new Date(),
      });
    });
    return (await this.getAsset(id))!;
  }

  async getAsset(id: string): Promise<PageAsset | undefined> {
    const row = await this.knex<AssetRow>('page_assets')
      .join('pages', 'pages.id', 'page_assets.page_id')
      .whereNull('pages.deleted_at')
      .where('page_assets.id', id)
      .first(...ASSET_COLUMNS);
    return row ? toAsset(row) : undefined;
  }

  async deleteAsset(id: string): Promise<void> {
    await this.knex('page_assets').where({ id }).delete();
  }

  private async grantsOf(
    db: Knex | Knex.Transaction,
    pageId: string,
  ): Promise<PageGrant[]> {
    const rows = await db('page_grants')
      .where({ page_id: pageId })
      .orderBy('principal_ref')
      .select('principal_ref', 'role');
    return rows.map(row => ({
      principalRef: row.principal_ref,
      role: row.role,
    }));
  }

  async listLabelsInUse(access?: PageAccess): Promise<string[]> {
    const query = this.knex('page_labels as pl')
      .join('pages', 'pages.id', 'pl.page_id')
      .whereNull('pages.deleted_at');
    if (access !== undefined) {
      applyPageAccess(query, access, 'pages');
    }
    const rows = await query.distinct('pl.label').orderBy('pl.label');
    return rows.map(row => row.label);
  }

  /** Turns rows into pages, with their labels sorted. */
  private async withLabels(
    db: Knex | Knex.Transaction,
    rows: PageRow[],
  ): Promise<Page[]> {
    if (rows.length === 0) {
      return [];
    }
    const labels = await db('page_labels')
      .whereIn(
        'page_id',
        rows.map(row => row.id),
      )
      .orderBy('label')
      .select('page_id', 'label');
    return rows.map(row =>
      toPage(
        row,
        labels.filter(l => l.page_id === row.id).map(l => l.label),
      ),
    );
  }

  /** Replaces the labels of a page. */
  private async writeLabels(
    tx: Knex.Transaction,
    pageId: string,
    labels: string[],
  ) {
    await tx('page_labels').where({ page_id: pageId }).delete();
    const unique = [...new Set(labels)];
    if (unique.length > 0) {
      await tx('page_labels').insert(
        unique.map(label => ({ page_id: pageId, label })),
      );
    }
  }

  private livePages(db: Knex | Knex.Transaction) {
    return db<PageRow>('pages').whereNull('deleted_at');
  }

  private async requireLivePage(
    db: Knex | Knex.Transaction,
    id: string,
    description: string,
  ): Promise<PageRow> {
    const row = await this.livePages(db).where({ id }).first();
    if (!row) {
      throw new NotFoundError(`${description} ${id} not found`);
    }
    return row;
  }

  /** Throws unless `parentId` is a live page outside the subtree of `id`. */
  private async assertNoCycle(
    tx: Knex.Transaction,
    id: string,
    parentId: string,
  ): Promise<void> {
    const visited = new Set<string>();
    let current: string | null = parentId;
    while (current) {
      if (current === id) {
        throw new ConflictError(
          `Page ${id} cannot be moved under itself or one of its descendants`,
        );
      }
      if (visited.has(current)) {
        throw new Error(`Page tree contains a cycle at ${current}`);
      }
      visited.add(current);
      const row: PageRow = await this.requireLivePage(
        tx,
        current,
        current === parentId ? 'Parent page' : 'Ancestor page',
      );
      current = row.parent_id;
    }
  }

  private revisionRow(
    pageId: string,
    revisionId: string,
    createdAt: Date,
    options: AppendRevisionOptions,
  ): RevisionRow {
    return {
      id: revisionId,
      page_id: pageId,
      title: options.title,
      content: JSON.stringify(options.content),
      content_text: contentToText(options.content),
      author_ref: options.authorRef,
      message: options.message || null,
      created_at: createdAt,
    };
  }
}
