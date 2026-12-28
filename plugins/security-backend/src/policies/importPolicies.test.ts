import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  BundlePolicy,
  PolicyImportResult,
} from '@beverts312/backstage-plugin-security-common';
import { applyDatabaseMigrations } from '../database/migrations';
import { PolicyStore } from '../database/PolicyStore';
import { ImportDecisions } from './planImport';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';

const policy = (
  id: string,
  overrides: Partial<BundlePolicy> = {},
): BundlePolicy => ({
  id,
  name: `Policy ${id}`,
  category: 'Resilience',
  severity: 'high',
  description: 'What it is.',
  remediation: '',
  targets: [{ kind: 'Resource', type: 'database' }],
  aliases: [],
  ...overrides,
});

const actions = ({ policies }: PolicyImportResult) =>
  Object.fromEntries(policies.map(({ id, action }) => [id, action]));

describe('importPolicies', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function setup(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    const store = new PolicyStore(knex);
    const importAll = (
      policies: BundlePolicy[],
      options: ImportDecisions & { dryRun?: boolean } = {},
    ) =>
      store.importPolicies(
        policies.map((item, index) => ({ position: index + 1, policy: item })),
        { authorRef: ALICE, comment: 'Imported', dryRun: false, ...options },
      );
    /** As an admin does in the UI. */
    const edit = async (id: string, change: Partial<BundlePolicy>) => {
      const { state, ...content } = change;
      const current = (await store.getPolicy(id))!;
      const { name, category, severity, description, remediation } = current;
      const { targets, aliases, revision } = current;
      return state
        ? store.changeState(id, {
            state,
            baseRevision: revision,
            authorRef: BOB,
          })
        : store.updatePolicy(id, {
            content: {
              name,
              category,
              severity,
              description,
              remediation,
              targets,
              aliases,
              ...content,
            },
            baseRevision: revision,
            authorRef: BOB,
          });
    };
    return { store, importAll, edit };
  }

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    it('creates policies, and changes nothing the second time', async () => {
      const { store, importAll } = await setup(databaseId);
      const bundle = [
        policy('A', { aliases: ['x'], state: 'enabled' }),
        policy('B', { targets: [{ kind: 'API' }, { kind: 'System' }] }),
      ];
      expect(await importAll(bundle, { dryRun: true })).toMatchObject({
        applied: false,
        summary: { create: 2 },
      });
      expect(await store.getPolicy('A')).toBeUndefined();

      expect(await importAll(bundle)).toMatchObject({
        applied: true,
        errors: [],
      });
      const created = await store.getPolicy('A');
      expect(created).toMatchObject({
        ...bundle[0],
        revision: 1,
        createdBy: ALICE,
      });
      expect(await store.getPolicy('B')).toMatchObject({
        state: 'draft',
        targets: [{ kind: 'API' }, { kind: 'System' }],
      });
      expect(
        (await store.listRevisions('A', { limit: 10, offset: 0 })).items,
      ).toMatchObject([
        { revision: 1, comment: 'Imported', snapshot: { state: 'enabled' } },
      ]);

      const again = await importAll(bundle);
      expect(actions(again)).toEqual({ A: 'unchanged', B: 'unchanged' });
      expect(await store.getPolicy('A')).toEqual(created);
    });

    it('updates what the bundle changed, without a question', async () => {
      const { store, importAll } = await setup(databaseId);
      await importAll([policy('A'), policy('B')]);
      const result = await importAll([
        policy('a', { severity: 'low', state: 'enabled' }),
        policy('B'),
      ]);
      expect(result.applied).toBe(true);
      expect(result.policies[0]).toEqual({
        id: 'A',
        name: 'Policy a',
        action: 'update',
        changes: ['name', 'severity', 'state'],
      });
      expect(await store.getPolicy('A')).toMatchObject({
        severity: 'low',
        state: 'enabled',
        revision: 2,
      });
    });

    it('flags what was edited since, and does nothing until decided', async () => {
      const { store, importAll, edit } = await setup(databaseId);
      await importAll([policy('A'), policy('B'), policy('C')]);
      await edit('A', { severity: 'low' });
      await edit('B', { severity: 'low' });

      const bundle = [
        policy('A', { name: 'New' }),
        policy('B', { name: 'New' }),
        policy('C', { name: 'New' }),
      ];
      const flagged = await importAll(bundle);
      expect(flagged.applied).toBe(false);
      expect(actions(flagged)).toEqual({
        A: 'conflict',
        B: 'conflict',
        C: 'update',
      });
      expect(flagged.policies[0]).toMatchObject({
        changes: ['name', 'severity'],
        conflict: { fields: ['severity'], revision: 2, updatedBy: BOB },
      });
      expect((await store.getPolicy('C'))!.revision).toBe(1);

      const decided = await importAll(bundle, {
        overwrite: [{ id: 'A', revision: 2 }],
        keep: ['b'],
      });
      expect(decided.applied).toBe(true);
      expect(actions(decided)).toEqual({ A: 'update', B: 'kept', C: 'update' });
      expect(await store.getPolicy('A')).toMatchObject({
        name: 'New',
        severity: 'high',
      });
      expect(await store.getPolicy('B')).toMatchObject({
        name: 'Policy B',
        severity: 'low',
      });
      // It is still an edit that the bundle would undo.
      expect(actions(await importAll(bundle))).toEqual({
        A: 'unchanged',
        B: 'conflict',
        C: 'unchanged',
      });
    });

    it('asks again if it was edited after the decision', async () => {
      const { importAll, edit } = await setup(databaseId);
      await importAll([policy('A')]);
      await edit('A', { severity: 'low' });
      await edit('A', { severity: 'medium' });
      const result = await importAll([policy('A')], {
        overwrite: [{ id: 'A', revision: 2 }],
      });
      expect(result).toMatchObject({
        applied: false,
        policies: [{ conflict: { revision: 3 } }],
      });
    });

    it('flags policies that were never imported', async () => {
      const { store, importAll } = await setup(databaseId);
      const { id, ...content } = policy('A');
      await store.createPolicy(id, { content, authorRef: BOB });
      const changed = policy('A', { severity: 'low' });
      expect(actions(await importAll([changed]))).toEqual({ A: 'conflict' });
      // Unless they are the same, and from then on they were.
      expect(actions(await importAll([policy('A')]))).toEqual({
        A: 'unchanged',
      });
      expect(actions(await importAll([changed]))).toEqual({ A: 'update' });
    });

    it('does not flag an edit that is in the bundle too', async () => {
      const { importAll, edit } = await setup(databaseId);
      await importAll([policy('A')]);
      await edit('A', { severity: 'low' });
      const same = policy('A', { severity: 'low' });
      expect(actions(await importAll([same]))).toEqual({ A: 'unchanged' });
      expect(
        actions(await importAll([policy('A', { severity: 'medium' })])),
      ).toEqual({ A: 'update' });
    });

    it('leaves the state alone unless the bundle has one', async () => {
      const { store, importAll, edit } = await setup(databaseId);
      await importAll([policy('A')]);
      await edit('A', { state: 'enabled' });
      const update = { name: 'New' };
      for (const state of [undefined, 'draft'] as const) {
        const result = await importAll([policy('A', { ...update, state })]);
        expect(result.applied).toBe(true);
        expect((await store.getPolicy('A'))!.state).toBe('enabled');
      }
      // Someone else enabled it, so disabling it is a question.
      const disabled = policy('A', { ...update, state: 'disabled' });
      expect((await importAll([disabled])).policies[0].conflict).toMatchObject({
        fields: ['state'],
      });
    });

    it('leaves retired policies alone', async () => {
      const { store, importAll, edit } = await setup(databaseId);
      await importAll([policy('A'), policy('B')]);
      await edit('A', { state: 'retired' });
      const result = await importAll([
        policy('A', { name: 'New', state: 'enabled' }),
        policy('B', { name: 'New' }),
      ]);
      expect(result.applied).toBe(true);
      expect(actions(result)).toEqual({ A: 'retired', B: 'update' });
      expect(await store.getPolicy('A')).toMatchObject({
        name: 'Policy A',
        state: 'retired',
      });
    });

    it('moves aliases between policies, but never shares them', async () => {
      const { store, importAll } = await setup(databaseId);
      await importAll([
        policy('A', { aliases: ['x'] }),
        policy('B', { aliases: ['y'] }),
        policy('Z'),
      ]);
      const swapped = await importAll([
        policy('A', { aliases: ['y'] }),
        policy('B', { aliases: ['x'] }),
      ]);
      expect(swapped.applied).toBe(true);
      expect((await store.getPolicy('A'))!.aliases).toEqual(['y']);

      const shared = await importAll([
        policy('A', { aliases: ['Z', 'c'] }),
        policy('B', { aliases: ['C', 'b'] }),
        policy('y'),
        policy('D'),
      ]);
      expect(shared.applied).toBe(false);
      expect(shared.errors).toEqual([
        {
          position: 1,
          id: 'A',
          field: 'aliases',
          message: "'Z' is already the ID of policy 'Z'",
        },
        {
          position: 2,
          id: 'B',
          field: 'aliases',
          message: "'C' is already an alias of policy 'A'",
        },
        {
          position: 2,
          id: 'B',
          field: 'aliases',
          message: "Can't have its own ID as an alias",
        },
      ]);
      expect(await store.getPolicy('D')).toBeUndefined();
      expect((await store.getPolicy('A'))!.aliases).toEqual(['y']);
    });

    it('imports 1,500 policies at once', async () => {
      const { store, importAll } = await setup(databaseId);
      const bundle = (severity: BundlePolicy['severity']) =>
        Array.from({ length: 1500 }, (_, i) =>
          policy(`P_${i}`, {
            severity,
            description: 'Long text. '.repeat(100),
            aliases: [`rule.${i}`, `other.${i}`],
          }),
        );
      const count = async () =>
        (await store.listPolicies({ limit: 1, offset: 0 })).totalCount;
      expect((await importAll(bundle('high'))).summary.create).toBe(1500);
      expect(await count()).toBe(1500);
      expect((await importAll(bundle('low'))).summary.update).toBe(1500);
      expect((await importAll(bundle('low'))).summary.unchanged).toBe(1500);
      expect(await count()).toBe(1500);
      expect(await store.getPolicy('p_1499')).toMatchObject({
        severity: 'low',
        revision: 2,
        aliases: ['rule.1499', 'other.1499'],
      });
    });
  });
});
