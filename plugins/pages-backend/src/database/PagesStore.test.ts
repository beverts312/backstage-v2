import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { ConflictError, NotFoundError } from '@backstage/errors';
import {
  EMPTY_PAGE_CONTENT,
  PageContent,
} from '@beverts312/backstage-plugin-pages-common';
import { Knex } from 'knex';
import { DatabaseAssetStorage } from '../assets/AssetStorage';
import { CreatePageOptions, DatabasePagesStore } from './PagesStore';
import { applyDatabaseMigrations } from './migrations';

jest.setTimeout(60_000);

const USER = 'user:default/alice';

function doc(text: string): PageContent {
  return {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

function pageOptions(
  overrides: Partial<CreatePageOptions> = {},
): CreatePageOptions {
  return {
    title: 'Getting started',
    slug: 'getting-started',
    ownerRef: USER,
    visibility: 'public',
    content: doc('Hello world'),
    createdBy: USER,
    ...overrides,
  };
}

describe('DatabasePagesStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    let knex: Knex;
    let store: DatabasePagesStore;

    beforeEach(async () => {
      knex = await databases.init(databaseId as TestDatabaseId);
      await applyDatabaseMigrations(knex);
      store = await DatabasePagesStore.create({ knex });
    });

    afterEach(async () => {
      await knex.destroy();
    });

    describe('createPage', () => {
      it('creates a draft page with a first revision', async () => {
        const page = await store.createPage(
          pageOptions({ entityRef: 'component:default/foo', message: 'init' }),
        );

        expect(page).toEqual({
          id: expect.any(String),
          slug: 'getting-started',
          title: 'Getting started',
          parentId: null,
          entityRef: 'component:default/foo',
          ownerRef: USER,
          visibility: 'public',
          status: 'draft',
          labels: [],
          latestRevisionId: expect.any(String),
          publishedRevisionId: null,
          publishedAt: null,
          createdBy: USER,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
        await expect(store.getPage(page.id)).resolves.toEqual(page);

        const revision = await store.getRevision(
          page.id,
          page.latestRevisionId,
        );
        expect(revision).toEqual({
          id: page.latestRevisionId,
          pageId: page.id,
          title: 'Getting started',
          authorRef: USER,
          message: 'init',
          createdAt: expect.any(String),
          content: doc('Hello world'),
        });
        const row = await knex('page_revisions')
          .where({ id: page.latestRevisionId })
          .first();
        expect(row.content_text).toBe('Hello world');
      });

      it('rejects duplicate top-level slugs', async () => {
        await store.createPage(pageOptions());
        await expect(store.createPage(pageOptions())).rejects.toThrow(
          ConflictError,
        );
      });

      it('scopes slug uniqueness to the parent', async () => {
        const a = await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(pageOptions({ slug: 'b' }));
        await store.createPage(pageOptions({ slug: 'intro', parentId: a.id }));
        await store.createPage(pageOptions({ slug: 'intro', parentId: b.id }));
        await store.createPage(pageOptions({ slug: 'intro' }));

        await expect(
          store.createPage(pageOptions({ slug: 'intro', parentId: a.id })),
        ).rejects.toThrow(ConflictError);
      });

      it('allows reusing the slug of a deleted page', async () => {
        const page = await store.createPage(pageOptions());
        await store.deletePage(page.id);
        await expect(store.createPage(pageOptions())).resolves.toMatchObject({
          slug: 'getting-started',
        });
      });

      it('rejects a missing or deleted parent', async () => {
        await expect(
          store.createPage(
            pageOptions({ parentId: '00000000-0000-4000-8000-000000000000' }),
          ),
        ).rejects.toThrow(NotFoundError);

        const parent = await store.createPage(pageOptions({ slug: 'parent' }));
        await store.deletePage(parent.id);
        await expect(
          store.createPage(pageOptions({ parentId: parent.id })),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('getPageBySlug', () => {
      it('finds pages by parent and slug', async () => {
        const root = await store.createPage(pageOptions({ slug: 'root' }));
        const child = await store.createPage(
          pageOptions({ slug: 'child', parentId: root.id }),
        );

        await expect(store.getPageBySlug(null, 'root')).resolves.toEqual(root);
        await expect(store.getPageBySlug(root.id, 'child')).resolves.toEqual(
          child,
        );
        await expect(
          store.getPageBySlug(null, 'child'),
        ).resolves.toBeUndefined();
      });
    });

    describe('labels', () => {
      it('stores, replaces and filters labels', async () => {
        const a = await store.createPage(
          pageOptions({ title: 'A', slug: 'a', labels: ['news', 'ops'] }),
        );
        const b = await store.createPage(
          pageOptions({ title: 'B', slug: 'b', labels: ['news'] }),
        );
        await store.createPage(pageOptions({ title: 'C', slug: 'c' }));
        expect(a.labels).toEqual(['news', 'ops']);

        const ids = async (options: Parameters<typeof store.listPages>[0]) =>
          (await store.listPages(options)).map(p => p.id);
        expect(await ids({ labels: ['news'] })).toEqual([a.id, b.id]);
        expect(await ids({ labels: ['ops', 'missing'] })).toEqual([a.id]);
        expect(await ids({ labels: ['news', 'ops'], match: 'all' })).toEqual([
          a.id,
        ]);

        const updated = await store.updatePage(a.id, { labels: ['ops'] });
        expect(updated.labels).toEqual(['ops']);
        expect(await ids({ labels: ['news'] })).toEqual([b.id]);
        expect(await store.listLabelsInUse()).toEqual(['news', 'ops']);
      });

      it('drops the labels of deleted pages from those in use', async () => {
        const page = await store.createPage(pageOptions({ labels: ['gone'] }));
        await store.deletePage(page.id);
        expect(await store.listLabelsInUse()).toEqual([]);
      });

      it('sorts by when pages were published, newest first', async () => {
        const a = await store.createPage(
          pageOptions({ title: 'A', slug: 'a' }),
        );
        const b = await store.createPage(
          pageOptions({ title: 'B', slug: 'b' }),
        );
        const draft = await store.createPage(
          pageOptions({ title: 'C', slug: 'c' }),
        );
        await store.setPublishedRevision(a.id, a.latestRevisionId);
        await new Promise(resolve => setTimeout(resolve, 5));
        const published = await store.setPublishedRevision(
          b.id,
          b.latestRevisionId,
        );
        expect(published.publishedAt).toEqual(expect.any(String));

        const sorted = await store.listPages({ sort: 'published' });
        expect(sorted.map(p => p.id)).toEqual([b.id, a.id, draft.id]);

        const unpublished = await store.setPublishedRevision(b.id, null);
        expect(unpublished.publishedAt).toBeNull();
      });
    });

    describe('listPages', () => {
      it('filters by parent, entity and status', async () => {
        const b = await store.createPage(
          pageOptions({ title: 'B', slug: 'b' }),
        );
        const a = await store.createPage(
          pageOptions({
            title: 'A',
            slug: 'a',
            entityRef: 'component:default/foo',
          }),
        );
        const child = await store.createPage(
          pageOptions({ title: 'C', slug: 'c', parentId: a.id }),
        );
        const published = await store.setPublishedRevision(
          b.id,
          b.latestRevisionId,
        );

        const ids = (pages: { id: string }[]) => pages.map(p => p.id);
        expect(ids(await store.listPages())).toEqual([a.id, b.id, child.id]);
        expect(ids(await store.listPages({ parentId: null }))).toEqual([
          a.id,
          b.id,
        ]);
        expect(ids(await store.listPages({ parentId: a.id }))).toEqual([
          child.id,
        ]);
        expect(
          ids(await store.listPages({ entityRef: 'component:default/foo' })),
        ).toEqual([a.id]);
        await expect(store.listPages({ status: 'published' })).resolves.toEqual(
          [published],
        );
        expect(ids(await store.listPages({ limit: 1, offset: 1 }))).toEqual([
          b.id,
        ]);
      });

      it('excludes deleted pages', async () => {
        const page = await store.createPage(pageOptions());
        await store.deletePage(page.id);
        await expect(store.listPages()).resolves.toEqual([]);
        await expect(store.getPage(page.id)).resolves.toBeUndefined();
      });
    });

    describe('updatePage', () => {
      it('updates metadata', async () => {
        const page = await store.createPage(pageOptions());
        const updated = await store.updatePage(page.id, {
          title: 'Renamed',
          slug: 'renamed',
          ownerRef: 'group:default/team',
          visibility: 'restricted',
        });
        expect(updated).toMatchObject({
          title: 'Renamed',
          slug: 'renamed',
          ownerRef: 'group:default/team',
          visibility: 'restricted',
          latestRevisionId: page.latestRevisionId,
        });
      });

      it('moves pages within the tree', async () => {
        const a = await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(pageOptions({ slug: 'b' }));
        await expect(
          store.updatePage(b.id, { parentId: a.id }),
        ).resolves.toMatchObject({ parentId: a.id });
        await expect(
          store.updatePage(b.id, { parentId: null }),
        ).resolves.toMatchObject({ parentId: null });
      });

      it('rejects cycles', async () => {
        const a = await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(
          pageOptions({ slug: 'b', parentId: a.id }),
        );
        const c = await store.createPage(
          pageOptions({ slug: 'c', parentId: b.id }),
        );
        await expect(
          store.updatePage(a.id, { parentId: a.id }),
        ).rejects.toThrow(ConflictError);
        await expect(
          store.updatePage(a.id, { parentId: c.id }),
        ).rejects.toThrow(ConflictError);
      });

      it('rejects slug conflicts and missing pages', async () => {
        await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(pageOptions({ slug: 'b' }));
        await expect(store.updatePage(b.id, { slug: 'a' })).rejects.toThrow(
          ConflictError,
        );
        await expect(
          store.updatePage('00000000-0000-4000-8000-000000000000', {
            title: 'x',
          }),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('revisions', () => {
      it('rejects a revision whose base is no longer the latest', async () => {
        const page = await store.createPage(pageOptions());
        const next = await store.appendRevision(page.id, {
          title: 'Next',
          content: doc('Next'),
          authorRef: USER,
          baseRevisionId: page.latestRevisionId,
        });
        await expect(
          store.appendRevision(page.id, {
            title: 'Stale',
            content: doc('Stale'),
            authorRef: USER,
            baseRevisionId: page.latestRevisionId,
          }),
        ).rejects.toThrow(ConflictError);
        await expect(store.getPage(page.id)).resolves.toMatchObject({
          title: 'Next',
          latestRevisionId: next.id,
        });
        await expect(store.listRevisions(page.id)).resolves.toHaveLength(2);
      });

      it('appends revisions and lists them newest first', async () => {
        const page = await store.createPage(pageOptions());
        const second = await store.appendRevision(page.id, {
          title: 'Second',
          content: doc('Second body'),
          authorRef: 'user:default/bob',
          message: 'edit',
        });
        const third = await store.appendRevision(page.id, {
          title: 'Third',
          content: EMPTY_PAGE_CONTENT,
          authorRef: USER,
        });

        const updated = await store.getPage(page.id);
        expect(updated).toMatchObject({
          title: 'Third',
          latestRevisionId: third.id,
          publishedRevisionId: null,
        });

        const revisions = await store.listRevisions(page.id);
        expect(revisions.map(r => r.id)).toEqual([
          third.id,
          second.id,
          page.latestRevisionId,
        ]);
        expect(revisions[1]).toEqual({
          id: second.id,
          pageId: page.id,
          title: 'Second',
          authorRef: 'user:default/bob',
          message: 'edit',
          createdAt: second.createdAt,
        });
        expect(revisions[0].message).toBeNull();
        await expect(
          store.listRevisions(page.id, { limit: 1, offset: 1 }),
        ).resolves.toEqual([revisions[1]]);

        await expect(store.getRevision(page.id, second.id)).resolves.toEqual(
          second,
        );
        const row = await knex('page_revisions')
          .where({ id: second.id })
          .first();
        expect(row.content_text).toBe('Second body');
      });

      it('does not return revisions of other or deleted pages', async () => {
        const a = await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(pageOptions({ slug: 'b' }));
        await expect(
          store.getRevision(b.id, a.latestRevisionId),
        ).resolves.toBeUndefined();

        await store.deletePage(a.id);
        await expect(
          store.getRevision(a.id, a.latestRevisionId),
        ).resolves.toBeUndefined();
        await expect(store.listRevisions(a.id)).rejects.toThrow(NotFoundError);
        await expect(
          store.appendRevision(a.id, {
            title: 'x',
            content: EMPTY_PAGE_CONTENT,
            authorRef: USER,
          }),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('setPublishedRevision', () => {
      it('publishes and unpublishes', async () => {
        const page = await store.createPage(pageOptions());
        const published = await store.setPublishedRevision(
          page.id,
          page.latestRevisionId,
        );
        expect(published).toMatchObject({
          status: 'published',
          publishedRevisionId: page.latestRevisionId,
        });

        const draft = await store.appendRevision(page.id, {
          title: 'Draft',
          content: EMPTY_PAGE_CONTENT,
          authorRef: USER,
        });
        await expect(store.getPage(page.id)).resolves.toMatchObject({
          status: 'published',
          latestRevisionId: draft.id,
          publishedRevisionId: page.latestRevisionId,
        });

        await expect(
          store.setPublishedRevision(page.id, null),
        ).resolves.toMatchObject({
          status: 'draft',
          publishedRevisionId: null,
        });
      });

      it("rejects another page's revision", async () => {
        const a = await store.createPage(pageOptions({ slug: 'a' }));
        const b = await store.createPage(pageOptions({ slug: 'b' }));
        await expect(
          store.setPublishedRevision(a.id, b.latestRevisionId),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('deletePage', () => {
      it('refuses to delete a page with live children', async () => {
        const parent = await store.createPage(pageOptions({ slug: 'parent' }));
        const child = await store.createPage(
          pageOptions({ slug: 'child', parentId: parent.id }),
        );
        await expect(store.deletePage(parent.id)).rejects.toThrow(
          ConflictError,
        );

        await store.deletePage(child.id);
        await store.deletePage(parent.id);
        await expect(store.getPage(parent.id)).resolves.toBeUndefined();
        await expect(store.deletePage(parent.id)).rejects.toThrow(
          NotFoundError,
        );
      });
    });

    describe('entity owner refs', () => {
      it('replaces and lists owner refs', async () => {
        const page = await store.createPage(pageOptions());
        await expect(store.getEntityOwnerRefs(page.id)).resolves.toEqual([]);

        await store.setEntityOwnerRefs(page.id, [
          'group:default/b',
          'group:default/a',
          'group:default/a',
        ]);
        await expect(store.getEntityOwnerRefs(page.id)).resolves.toEqual([
          'group:default/a',
          'group:default/b',
        ]);

        await store.setEntityOwnerRefs(page.id, ['user:default/alice']);
        await expect(store.getEntityOwnerRefs(page.id)).resolves.toEqual([
          'user:default/alice',
        ]);

        await store.setEntityOwnerRefs(page.id, []);
        await expect(store.getEntityOwnerRefs(page.id)).resolves.toEqual([]);
      });

      it('lists live pages attached to entities', async () => {
        await store.createPage(pageOptions());
        const a = await store.createPage(
          pageOptions({ slug: 'a', entityRef: 'component:default/a' }),
        );
        const b = await store.createPage(
          pageOptions({ slug: 'b', entityRef: 'component:default/b' }),
        );
        const gone = await store.createPage(
          pageOptions({ slug: 'gone', entityRef: 'component:default/a' }),
        );
        await store.deletePage(gone.id);

        const pages = await store.listEntityPages();
        expect(pages).toHaveLength(2);
        expect(pages).toEqual(
          expect.arrayContaining([
            { pageId: a.id, entityRef: 'component:default/a' },
            { pageId: b.id, entityRef: 'component:default/b' },
          ]),
        );
      });
    });

    describe('grants', () => {
      it('replaces and lists grants sorted by principal', async () => {
        const page = await store.createPage(pageOptions());
        await expect(store.getGrants(page.id)).resolves.toEqual([]);

        const grants = await store.setGrants(page.id, [
          { principalRef: 'user:default/bob', role: 'editor' },
          { principalRef: 'group:default/team', role: 'viewer' },
        ]);
        expect(grants).toEqual([
          { principalRef: 'group:default/team', role: 'viewer' },
          { principalRef: 'user:default/bob', role: 'editor' },
        ]);
        await expect(store.getGrants(page.id)).resolves.toEqual(grants);

        await expect(store.setGrants(page.id, [])).resolves.toEqual([]);
      });

      it('rejects a missing page', async () => {
        await expect(
          store.getGrants('00000000-0000-4000-8000-000000000000'),
        ).rejects.toThrow(NotFoundError);
        await expect(
          store.setGrants('00000000-0000-4000-8000-000000000000', []),
        ).rejects.toThrow(NotFoundError);
      });
    });

    describe('getPageResources', () => {
      it('returns live pages with grants and entity owners', async () => {
        const page = await store.createPage(pageOptions());
        const other = await store.createPage(pageOptions({ slug: 'other' }));
        const gone = await store.createPage(pageOptions({ slug: 'gone' }));
        await store.deletePage(gone.id);
        await store.setGrants(page.id, [
          { principalRef: 'user:default/bob', role: 'admin' },
        ]);
        await store.setEntityOwnerRefs(page.id, ['group:default/team']);

        const resources = await store.getPageResources([
          page.id,
          other.id,
          gone.id,
        ]);
        expect(resources).toHaveLength(2);
        expect(resources.find(r => r.id === page.id)).toEqual({
          ...(await store.getPage(page.id)),
          grants: [{ principalRef: 'user:default/bob', role: 'admin' }],
          entityOwnerRefs: ['group:default/team'],
        });
        expect(resources.find(r => r.id === other.id)).toMatchObject({
          grants: [],
          entityOwnerRefs: [],
        });
        await expect(store.getPageResources([])).resolves.toEqual([]);
      });
    });

    describe('assets', () => {
      const assetOptions = (pageId: string) => ({
        pageId,
        filename: 'diagram.png',
        mimeType: 'image/png',
        size: 4,
        createdBy: USER,
      });

      it('records asset metadata and keeps bytes in the database', async () => {
        const page = await store.createPage(pageOptions());
        const asset = await store.createAsset(assetOptions(page.id));
        expect(asset).toEqual({
          id: expect.any(String),
          pageId: page.id,
          filename: 'diagram.png',
          mimeType: 'image/png',
          size: 4,
          createdBy: USER,
          createdAt: expect.any(String),
        });
        await expect(store.getAsset(asset.id)).resolves.toEqual(asset);

        const storage = new DatabaseAssetStorage(knex);
        await expect(storage.get(asset)).resolves.toBeUndefined();
        await storage.put(asset, Buffer.from([1, 2, 3, 4]));
        const data = await storage.get(asset);
        expect(data && [...data]).toEqual([1, 2, 3, 4]);
      });

      it('refuses assets for missing pages', async () => {
        await expect(
          store.createAsset(
            assetOptions('00000000-0000-4000-8000-000000000000'),
          ),
        ).rejects.toThrow(NotFoundError);
        await expect(
          new DatabaseAssetStorage(knex).put(
            {
              ...assetOptions('00000000-0000-4000-8000-000000000000'),
              id: '00000000-0000-4000-8000-000000000001',
              createdAt: new Date().toISOString(),
            },
            Buffer.from('x'),
          ),
        ).rejects.toThrow('has no metadata row');
      });

      it('hides assets of deleted pages and deletes assets', async () => {
        const page = await store.createPage(pageOptions());
        const kept = await store.createPage(pageOptions({ slug: 'kept' }));
        const asset = await store.createAsset(assetOptions(page.id));
        const other = await store.createAsset(assetOptions(kept.id));

        await store.deletePage(page.id);
        await expect(store.getAsset(asset.id)).resolves.toBeUndefined();

        await store.deleteAsset(other.id);
        await expect(store.getAsset(other.id)).resolves.toBeUndefined();
      });
    });
  });
});
