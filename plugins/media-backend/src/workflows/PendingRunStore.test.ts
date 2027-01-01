import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { MIGRATIONS_DIRECTORY } from '../database';
import { PendingRunStore } from './PendingRunStore';

jest.setTimeout(60_000);

describe('PendingRunStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'has one run of each workflow for an asset, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const pending = await PendingRunStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const run = (workflow: string, startedBy: string, day: number) => ({
        ...{ assetRef: 'mediaasset:default/beach', workflow, startedBy },
        createdAt: new Date(Date.UTC(2026, 0, day)),
        isChosen: day === 2,
      });
      const metadata = run('metadata', 'user:default/jane', 1);
      await pending.add([]);
      await pending.add([metadata, run('proxy', 'user:default/jane', 1)]);
      // An asset that was deleted, and imported again.
      const again = run('proxy', 'user:default/kim', 2);
      await pending.add([again]);
      expect(await pending.list()).toEqual([metadata, again]);
      await pending.remove(metadata);
      expect(await pending.list()).toEqual([again]);

      // That of imports, and then that of pending runs.
      await knex.migrate.down({ directory: MIGRATIONS_DIRECTORY });
      await knex.migrate.down({ directory: MIGRATIONS_DIRECTORY });
      expect(await knex.schema.hasTable('media_pending_runs')).toBe(false);
    },
  );
});
