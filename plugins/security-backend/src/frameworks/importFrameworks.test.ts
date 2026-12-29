import { TestDatabaseId, TestDatabases } from '@backstage/backend-test-utils';
import {
  BundleFramework,
  BundlePolicy,
} from '@beverts312/backstage-plugin-security-common';
import { FrameworkStore } from '../database/FrameworkStore';
import { applyDatabaseMigrations } from '../database/migrations';
import { PolicyStore } from '../database/PolicyStore';
import { ImportDecisions } from '../policies/planImport';

jest.setTimeout(60_000);

const ALICE = 'user:default/alice';
const BOB = 'user:default/bob';

const policy = (id: string, aliases: string[] = []): BundlePolicy => ({
  id,
  name: `Policy ${id}`,
  category: 'Resilience',
  severity: 'high',
  description: 'What it is.',
  remediation: '',
  targets: [{ kind: 'Resource' }],
  aliases,
});

const framework = (
  controls: Record<string, string[]>,
  more: Partial<BundleFramework> = {},
): BundleFramework => ({
  id: 'FW',
  name: 'Example',
  description: '',
  controls: Object.entries(controls).map(([id, policies]) => ({
    id,
    name: `Control ${id}`,
    description: '',
    policies,
  })),
  ...more,
});

describe('importing frameworks', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  async function setup(databaseId: TestDatabaseId) {
    const knex = await databases.init(databaseId);
    await applyDatabaseMigrations(knex);
    const policies = new PolicyStore(knex);
    const frameworks = new FrameworkStore(knex);
    const run = async (
      given: { policies?: BundlePolicy[]; framework: BundleFramework },
      frameworkDecisions: ImportDecisions = {},
      dryRun = false,
    ) =>
      policies.importPolicies(
        (given.policies ?? []).map((item, index) => ({
          position: index + 1,
          policy: item,
        })),
        {
          authorRef: ALICE,
          dryRun,
          frameworks: [{ position: 1, framework: given.framework }],
          frameworkDecisions,
        },
      );
    const mapping = async () =>
      Object.fromEntries(
        (await frameworks.getFramework('FW')).controls.map(c => [
          c.id,
          c.policies.map(({ id }) => id),
        ]),
      );
    /** As an admin does in the UI. */
    const edit = async (content: BundleFramework) => {
      const { id, ...rest } = content;
      const { revision } = await frameworks.getFramework(id);
      return frameworks.updateFramework(id, {
        content: rest,
        baseRevision: revision,
        authorRef: BOB,
      });
    };
    return { edit, frameworks, mapping, policies, run };
  }

  describe.each(databases.eachSupportedId())('%p', databaseId => {
    it('maps to policies of the same bundle, by ID or alias', async () => {
      const { frameworks, mapping, policies, run } = await setup(databaseId);
      const bundle = {
        policies: [policy('A', ['scan/a']), policy('B')],
        framework: framework({
          '1.10': ['b'],
          '1.9': ['SCAN/A', 'A'],
          '2': [],
        }),
      };
      expect(await run(bundle, {}, true)).toMatchObject({
        applied: false,
        errors: [],
        frameworks: { summary: { create: 1 } },
      });
      expect(await frameworks.listFrameworks()).toEqual([]);

      expect((await run(bundle)).applied).toBe(true);
      expect(await mapping()).toEqual({ '1.9': ['A'], '1.10': ['B'], '2': [] });
      expect(
        (await frameworks.getFramework('fw')).controls.map(({ id }) => id),
      ).toEqual(['1.9', '1.10', '2']);

      const again = await run(bundle);
      expect(again.frameworks.summary).toMatchObject({ unchanged: 1 });
      expect(await frameworks.getFramework('FW')).toMatchObject({
        revision: 1,
        createdBy: ALICE,
      });
      expect(await policies.getPolicy('A')).toMatchObject({ revision: 1 });
    });

    it('saves nothing, policies included, if a policy is unknown', async () => {
      const { frameworks, policies, run } = await setup(databaseId);
      const result = await run({
        policies: [policy('A')],
        framework: framework({ '1': ['A', 'nope'] }),
      });
      expect(result).toMatchObject({
        applied: false,
        errors: [
          {
            position: 1,
            id: 'FW',
            isFramework: true,
            field: 'control 1',
            message: "There is no policy 'nope'",
          },
        ],
      });
      expect(await policies.getPolicy('A')).toBeUndefined();
      expect(await frameworks.listFrameworks()).toEqual([]);
    });

    it('does not undo edits without asking', async () => {
      const { edit, frameworks, mapping, run } = await setup(databaseId);
      const policies = [policy('A'), policy('B')];
      await run({ policies, framework: framework({ '1': ['A'], '2': [] }) });
      await edit(framework({ '1': ['A'], '2': ['B'] }));

      // Another control is no conflict, if it's as edited otherwise.
      const other = framework({ '1': ['B'], '2': ['B'] });
      expect((await run({ framework: other })).applied).toBe(true);
      await edit(framework({ '1': ['A', 'B'], '2': ['B'] }));

      const next = {
        framework: framework({ '1': ['A'], '2': ['B'], '3': [] }),
      };
      const asked = await run({ policies: [policy('C')], ...next });
      expect(asked.applied).toBe(false);
      expect(asked.frameworks.items).toEqual([
        {
          id: 'FW',
          name: 'Example',
          action: 'conflict',
          changes: ['control 1', 'control 3'],
          conflict: {
            fields: ['control 1'],
            revision: 4,
            updatedBy: BOB,
            updatedAt: expect.any(String),
          },
        },
      ]);

      const kept = await run(next, { keep: ['fw'] });
      expect(kept).toMatchObject({
        applied: true,
        frameworks: { summary: { kept: 1 } },
      });
      expect(await mapping()).toEqual({ '1': ['A', 'B'], '2': ['B'] });

      const old = await run(next, { overwrite: [{ id: 'FW', revision: 3 }] });
      expect(old.applied).toBe(false);
      const done = await run(next, { overwrite: [{ id: 'FW', revision: 4 }] });
      expect(done.applied).toBe(true);
      expect(await mapping()).toEqual({ '1': ['A'], '2': ['B'], '3': [] });
      expect(await frameworks.getFramework('FW')).toMatchObject({
        revision: 5,
      });
    });

    it('keeps the revision if an edit changes nothing', async () => {
      const { edit, run } = await setup(databaseId);
      const same = framework({ '1': ['A'] }, { version: '2' });
      await run({ policies: [policy('A')], framework: same });
      expect((await edit(same)).revision).toBe(1);
    });
  });
});
