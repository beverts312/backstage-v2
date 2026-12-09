import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import { PermissionCriteria } from '@backstage/plugin-permission-common';
import { EMPTY_PAGE_CONTENT } from '@beverts312/backstage-plugin-pages-common';
import { Knex } from 'knex';
import { DatabasePagesStore } from './database/PagesStore';
import { applyDatabaseMigrations } from './database/migrations';
import {
  PageFilter,
  PageResource,
  bothAccess,
  eitherAccess,
  hasGrant,
  isEntityOwner,
  isOwner,
  isPublic,
  isPublished,
} from './permissions';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';
const TEAM = 'group:default/team-a';

/** A permission condition, as a policy would build it from a rule. */
type Condition = {
  rule: {
    apply(page: PageResource, params: any): boolean;
    toQuery(params: any): PermissionCriteria<PageFilter>;
  };
  params?: unknown;
};

/** Evaluates criteria of conditions in memory, the way `apply` does. */
function applyCriteria(
  criteria: PermissionCriteria<Condition>,
  page: PageResource,
): boolean {
  if ('allOf' in criteria) {
    return criteria.allOf.every(c => applyCriteria(c, page));
  }
  if ('anyOf' in criteria) {
    return criteria.anyOf.some(c => applyCriteria(c, page));
  }
  if ('not' in criteria) {
    return !applyCriteria(criteria.not, page);
  }
  return criteria.rule.apply(page, criteria.params);
}

/** Turns criteria of conditions into a SQL filter, the way `toQuery` does. */
function toQuery(
  criteria: PermissionCriteria<Condition>,
): PermissionCriteria<PageFilter> {
  if ('allOf' in criteria) {
    return { allOf: criteria.allOf.map(toQuery) as any };
  }
  if ('anyOf' in criteria) {
    return { anyOf: criteria.anyOf.map(toQuery) as any };
  }
  if ('not' in criteria) {
    return { not: toQuery(criteria.not) };
  }
  return criteria.rule.toQuery(criteria.params);
}

const cases: Array<[string, PermissionCriteria<Condition>]> = [
  ['IS_OWNER', { rule: isOwner, params: { claims: [ALICE] } }],
  [
    'IS_OWNER, mixed case',
    { rule: isOwner, params: { claims: ['User:Default/Bob'] } },
  ],
  ['IS_OWNER, no claims', { rule: isOwner, params: { claims: [] } }],
  ['IS_ENTITY_OWNER', { rule: isEntityOwner, params: { claims: [TEAM] } }],
  [
    'IS_ENTITY_OWNER, no claims',
    { rule: isEntityOwner, params: { claims: [] } },
  ],
  [
    'HAS_GRANT viewer',
    { rule: hasGrant, params: { claims: [BOB, TEAM], minRole: 'viewer' } },
  ],
  [
    'HAS_GRANT editor',
    { rule: hasGrant, params: { claims: [BOB, TEAM], minRole: 'editor' } },
  ],
  [
    'HAS_GRANT admin',
    { rule: hasGrant, params: { claims: [BOB, TEAM], minRole: 'admin' } },
  ],
  ['IS_PUBLISHED', { rule: isPublished }],
  ['IS_PUBLIC', { rule: isPublic }],
  [
    'a read policy',
    {
      anyOf: [
        { rule: isOwner, params: { claims: [BOB, TEAM] } },
        { rule: isEntityOwner, params: { claims: [BOB, TEAM] } },
        { rule: hasGrant, params: { claims: [BOB, TEAM], minRole: 'viewer' } },
        { allOf: [{ rule: isPublished }, { rule: isPublic }] },
      ],
    },
  ],
  ['NOT IS_PUBLIC', { not: { rule: isPublic } }],
];

describe('page permission rules', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    let knex: Knex;
    let store: DatabasePagesStore;
    let ids: string[];

    beforeAll(async () => {
      knex = await databases.init(databaseId as TestDatabaseId);
      await applyDatabaseMigrations(knex);
      store = await DatabasePagesStore.create({ knex });

      const page = (slug: string, ownerRef: string, visibility = 'public') =>
        store.createPage({
          title: slug,
          slug,
          ownerRef,
          visibility: visibility as 'public' | 'restricted',
          content: EMPTY_PAGE_CONTENT,
          createdBy: ownerRef,
        });

      const owned = await page('owned-by-alice', ALICE);
      const restricted = await page('restricted', ALICE, 'restricted');
      const published = await page('published', ALICE);
      await store.setPublishedRevision(
        published.id,
        published.latestRevisionId,
      );
      const publishedRestricted = await page(
        'published-restricted',
        ALICE,
        'restricted',
      );
      await store.setPublishedRevision(
        publishedRestricted.id,
        publishedRestricted.latestRevisionId,
      );
      const bobs = await page('owned-by-bob', BOB);
      const entity = await page('team-entity', ALICE, 'restricted');
      await store.setEntityOwnerRefs(entity.id, [TEAM, 'group:default/other']);
      const viewer = await page('bob-viewer', ALICE, 'restricted');
      await store.setGrants(viewer.id, [{ principalRef: BOB, role: 'viewer' }]);
      const editor = await page('team-editor', ALICE, 'restricted');
      await store.setGrants(editor.id, [
        { principalRef: TEAM, role: 'editor' },
        { principalRef: 'user:default/carol', role: 'admin' },
      ]);
      const admin = await page('bob-admin', ALICE, 'restricted');
      await store.setGrants(admin.id, [{ principalRef: BOB, role: 'admin' }]);
      const deleted = await page('deleted', BOB);
      await store.deletePage(deleted.id);

      ids = [
        owned,
        restricted,
        published,
        publishedRestricted,
        bobs,
        entity,
        viewer,
        editor,
        admin,
      ].map(p => p.id);
    });

    afterAll(async () => {
      await knex.destroy();
    });

    it.each(cases)('%s: apply and toQuery agree', async (_name, criteria) => {
      const resources = await store.getPageResources(ids);
      const applied = resources
        .filter(page => applyCriteria(criteria, page))
        .map(page => page.slug)
        .sort();
      const queried = (
        await store.listPages({ access: toQuery(criteria), limit: 1000 })
      )
        .map(page => page.slug)
        .sort();

      expect(queried).toEqual(applied);
      expect(queried).not.toContain('deleted');
    });

    it('gives the expected pages for a read policy', async () => {
      const [, criteria] = cases.find(([name]) => name === 'a read policy')!;
      const slugs = (
        await store.listPages({ access: toQuery(criteria), limit: 1000 })
      )
        .map(page => page.slug)
        .sort();
      expect(slugs).toEqual([
        'bob-admin',
        'bob-viewer',
        'owned-by-bob',
        'published',
        'team-editor',
        'team-entity',
      ]);
    });

    it('lists no pages for none and every page for all', async () => {
      await expect(store.listPages({ access: 'none' })).resolves.toEqual([]);
      await expect(store.listPages({ access: 'all' })).resolves.toHaveLength(
        ids.length,
      );
    });
  });
});

describe('combining accesses', () => {
  const published = { rule: 'published' } as const;
  const isPublicFilter = { rule: 'public' } as const;

  it('intersects', () => {
    expect(bothAccess('all', published)).toBe(published);
    expect(bothAccess(published, 'all')).toBe(published);
    expect(bothAccess('none', 'all')).toBe('none');
    expect(bothAccess(published, isPublicFilter)).toEqual({
      allOf: [published, isPublicFilter],
    });
  });

  it('unites', () => {
    expect(eitherAccess('all', 'none')).toBe('all');
    expect(eitherAccess('none', published)).toBe(published);
    expect(eitherAccess('none', 'none')).toBe('none');
    expect(eitherAccess(published, isPublicFilter)).toEqual({
      anyOf: [published, isPublicFilter],
    });
  });
});
