import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  PolicyContent,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { applyDatabaseMigrations } from './migrations';
import { ListPoliciesOptions, PolicyStore } from './PolicyStore';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';

function content(overrides: Partial<PolicyContent> = {}): PolicyContent {
  return {
    name: 'Databases have backups',
    category: 'Resilience',
    severity: 'high',
    description: 'Every database has daily backups.',
    remediation: 'Turn them on.',
    targets: [{ kind: 'Resource', type: 'database' }],
    aliases: [],
    ...overrides,
  };
}

describe('PolicyStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function createStore(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    const store = new PolicyStore(knex);
    const create = (id: string, overrides?: Partial<PolicyContent>) =>
      store.createPolicy(id, {
        content: content(overrides),
        authorRef: ALICE,
      });
    /** Changes the state of a policy from whatever it is now. */
    const setState = async (id: string, state: PolicyState) =>
      store.changeState(id, {
        state,
        baseRevision: (await store.getPolicy(id))!.revision,
        authorRef: ALICE,
      });
    const list = async (options: Partial<ListPoliciesOptions> = {}) =>
      (
        await store.listPolicies({ limit: 100, offset: 0, ...options })
      ).items.map(policy => policy.id);
    return { store, create, setState, list };
  }

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    it('creates drafts, and finds them by ID in any case', async () => {
      const { store, create } = await createStore(databaseId);
      const targets: PolicyContent['targets'] = [
        { kind: 'Resource', type: 'database', vendor: 'aws' },
        { kind: 'API' },
      ];
      const created = await create('DB_01', { targets, aliases: ['z', 'a'] });
      expect(created).toEqual({
        ...content({ targets, aliases: ['z', 'a'] }),
        id: 'DB_01',
        state: 'draft',
        revision: 1,
        createdBy: ALICE,
        createdAt: expect.stringMatching(/^\d{4}-.*Z$/),
        updatedBy: ALICE,
        updatedAt: created.createdAt,
      });
      await expect(store.getPolicy('db_01')).resolves.toEqual(created);
      await expect(store.getPolicy('z')).resolves.toBeUndefined();
    });

    it('keeps IDs unique across the IDs and aliases of all policies', async () => {
      const { store, create, list } = await createStore(databaseId);
      await create('DB_01', { aliases: ['CKV_1'] });
      await create('DB_02');

      await expect(create('db_01')).rejects.toThrow(
        "'db_01' is already the ID of policy 'DB_01'",
      );
      await expect(create('ckv_1')).rejects.toThrow(
        "'ckv_1' is already an alias of policy 'DB_01'",
      );
      await expect(create('DB_03', { aliases: ['db_02'] })).rejects.toThrow(
        "'db_02' is already the ID of policy 'DB_02'",
      );
      await expect(create('DB_03', { aliases: ['Db_03'] })).rejects.toThrow(
        "Policy 'DB_03' can't have its own ID as an alias",
      );
      const update = { baseRevision: 1, authorRef: ALICE };
      await expect(
        store.updatePolicy('DB_02', {
          ...update,
          content: content({ aliases: ['Ckv_1'] }),
        }),
      ).rejects.toMatchObject({ name: 'ConflictError' });
      await expect(list()).resolves.toEqual(['DB_01', 'DB_02']);
      await expect(store.getPolicy('DB_02')).resolves.toMatchObject({
        revision: 1,
        aliases: [],
      });

      // An alias is free again once its policy no longer has it.
      await store.updatePolicy('DB_01', { ...update, content: content() });
      await store.updatePolicy('DB_02', {
        ...update,
        content: content({ aliases: ['CKV_1'] }),
      });
      await expect(store.resolveIds(['ckv_1'])).resolves.toEqual(
        new Map([['ckv_1', { policyId: 'DB_02', state: 'draft' }]]),
      );
    });

    it('lets only one of several simultaneous creates have a name', async () => {
      const { create, list } = await createStore(databaseId);
      const results = await Promise.allSettled(
        ['A', 'B', 'C', 'D'].map(id => create(id, { aliases: ['same'] })),
      );
      const failed = results.flatMap(r =>
        r.status === 'rejected' ? [r.reason.name] : [],
      );
      expect(failed).toEqual(Array(3).fill('ConflictError'));
      await expect(list()).resolves.toHaveLength(1);
    });

    it('refuses a change that is not based on the current revision', async () => {
      const { store, create } = await createStore(databaseId);
      await create('DB_01');
      const update = (name: string, authorRef: string) =>
        store.updatePolicy('DB_01', {
          content: content({ name }),
          baseRevision: 1,
          authorRef,
        });

      const results = await Promise.allSettled([
        update('By Alice', ALICE),
        update('By Bob', BOB),
      ]);
      const [winner] = results.flatMap(r =>
        r.status === 'fulfilled' ? [r.value] : [],
      );
      const [error] = results.flatMap(r =>
        r.status === 'rejected' ? [r.reason] : [],
      );
      expect(error.name).toBe('ConflictError');
      expect(error.message).toContain('changed by someone else');
      expect(winner.revision).toBe(2);
      await expect(store.getPolicy('DB_01')).resolves.toEqual(winner);

      await expect(
        store.changeState('DB_01', {
          state: 'enabled',
          baseRevision: 1,
          authorRef: BOB,
        }),
      ).rejects.toMatchObject({ name: 'ConflictError' });
      await expect(update('Again', BOB)).rejects.toMatchObject({
        name: 'ConflictError',
      });
    });

    it('keeps a revision of every change, newest first', async () => {
      const { store, create } = await createStore(databaseId);
      await create('DB_01');
      await store.updatePolicy('DB_01', {
        content: content({ severity: 'critical' }),
        baseRevision: 1,
        authorRef: BOB,
        comment: 'After the incident',
      });
      await store.changeState('DB_01', {
        state: 'enabled',
        baseRevision: 2,
        authorRef: ALICE,
      });
      // The same again, which is no change.
      await expect(
        store.updatePolicy('DB_01', {
          content: content({ severity: 'critical' }),
          baseRevision: 3,
          authorRef: BOB,
        }),
      ).resolves.toMatchObject({ revision: 3, updatedBy: ALICE });

      const page = { limit: 10, offset: 0 };
      const createdAt = expect.any(String);
      const { items, totalCount } = await store.listRevisions('db_01', page);
      expect(totalCount).toBe(3);
      expect(items).toEqual([
        {
          revision: 3,
          snapshot: {
            content: content({ severity: 'critical' }),
            state: 'enabled',
          },
          authorRef: ALICE,
          createdAt,
        },
        {
          revision: 2,
          snapshot: {
            content: content({ severity: 'critical' }),
            state: 'draft',
          },
          authorRef: BOB,
          comment: 'After the incident',
          createdAt,
        },
        {
          revision: 1,
          snapshot: { content: content(), state: 'draft' },
          authorRef: ALICE,
          createdAt,
        },
      ]);
      const second = await store.listRevisions('DB_01', {
        limit: 1,
        offset: 1,
      });
      expect(second.items.map(item => item.revision)).toEqual([2]);
      await expect(store.listRevisions('none', page)).rejects.toMatchObject({
        name: 'NotFoundError',
      });
    });

    it('allows only some changes of state, and no edits when retired', async () => {
      const { store, create, setState } = await createStore(databaseId);
      await create('DB_01', { aliases: ['CKV_1'] });
      await setState('DB_01', 'enabled');
      await expect(setState('DB_01', 'draft')).rejects.toThrow(
        "Policy 'DB_01' is enabled, and can only change to disabled or retired",
      );
      const retired = await setState('DB_01', 'retired');
      await expect(setState('DB_01', 'enabled')).rejects.toThrow(
        'can only change to disabled',
      );
      const edit = (baseRevision: number) =>
        store.updatePolicy('DB_01', {
          content: content({ name: 'New' }),
          baseRevision,
          authorRef: ALICE,
        });
      await expect(edit(retired.revision)).rejects.toThrow('is retired');
      await expect(store.resolveIds(['CKV_1', 'none'])).resolves.toEqual(
        new Map([['CKV_1', { policyId: 'DB_01', state: 'retired' }]]),
      );

      const { revision } = await setState('DB_01', 'disabled');
      await expect(edit(revision)).resolves.toMatchObject({ name: 'New' });
    });

    it('lists each category once', async () => {
      const { store, create } = await createStore(databaseId);
      await expect(store.listCategories()).resolves.toEqual([]);
      await create('A', { category: 'Resilience' });
      await create('B', { category: 'access' });
      await create('C', { category: 'Resilience' });
      await expect(store.listCategories()).resolves.toEqual([
        'access',
        'Resilience',
      ]);
    });

    it('filters and pages', async () => {
      const { store, create, setState, list } = await createStore(databaseId);
      await create('db.backups', { aliases: ['CKV_133'] });
      await create('Bucket_Public', {
        name: 'Buckets are private',
        category: 'Access',
        severity: 'critical',
        description: '100% of buckets',
        targets: [
          { kind: 'Resource', type: 'bucket', vendor: 'aws' },
          { kind: 'Resource', type: 'bucket', vendor: 'google' },
        ],
      });
      await create('any.owner', {
        name: 'Everything has an owner',
        category: 'Access',
        severity: 'low',
        description: 'Somebody',
        targets: [{ kind: 'Resource' }, { kind: 'Component' }],
      });
      await setState('any.owner', 'enabled');

      await expect(list()).resolves.toEqual([
        'any.owner',
        'Bucket_Public',
        'db.backups',
      ]);
      await expect(list({ categories: ['Access'] })).resolves.toHaveLength(2);
      await expect(list({ severities: ['critical', 'high'] })).resolves.toEqual(
        ['Bucket_Public', 'db.backups'],
      );
      await expect(list({ states: ['enabled'] })).resolves.toEqual([
        'any.owner',
      ]);

      // In the ID, an alias, the name and the description.
      await expect(list({ q: 'T_PUB' })).resolves.toEqual(['Bucket_Public']);
      await expect(list({ q: 'ckv' })).resolves.toEqual(['db.backups']);
      await expect(list({ q: 'an OWNER' })).resolves.toEqual(['any.owner']);
      await expect(list({ q: '100%' })).resolves.toEqual(['Bucket_Public']);
      await expect(list({ q: '%' })).resolves.toEqual(['Bucket_Public']);

      const target = (
        kind?: 'Resource' | 'Component',
        type?: string,
        vendor?: string,
      ) => list({ target: { kind, type, vendor } });
      await expect(target('Resource', 'Bucket', 'AWS')).resolves.toEqual([
        'any.owner',
        'Bucket_Public',
      ]);
      await expect(target('Resource', 'bucket', 'cloudflare')).resolves.toEqual(
        ['any.owner'],
      );
      await expect(target('Component', 'bucket')).resolves.toEqual([
        'any.owner',
      ]);

      const page = await store.listPolicies({ limit: 1, offset: 1 });
      expect(page.totalCount).toBe(3);
      expect(page.items.map(policy => policy.id)).toEqual(['Bucket_Public']);
      expect(page.items[0]).not.toHaveProperty('description');
      expect(page.items[0].targets).toHaveLength(2);

      const [first] = (
        await store.listPolicies({ limit: 1, offset: 0, withDescription: true })
      ).items;
      expect(first.description).toBe(
        (await store.getPolicy(first.id))!.description,
      );
      expect(first).not.toHaveProperty('remediation');
    });
  });
});
