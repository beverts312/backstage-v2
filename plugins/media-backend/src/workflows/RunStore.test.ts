import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { randomUUID } from 'crypto';
import { MIGRATIONS_DIRECTORY } from '../database';
import { RunStore } from './RunStore';

jest.setTimeout(60_000);

const BEACH = 'mediaasset:default/beach';
const rowOf = (asset: string, startedAt: string) => ({
  id: randomUUID(),
  asset_ref: asset,
  workflow: 'proxy',
  namespace: 'default',
  temporal_id: 'media-proxy-x',
  started_by: 'user:default/jane',
  started_at: new Date(startedAt),
});

describe('RunStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'keeps old runs and how they ended, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const directory = MIGRATIONS_DIRECTORY;
      await knex.migrate.up({ directory });
      // From before there were results.
      const rows = [
        rowOf(BEACH, '2020-01-01T00:00:00Z'),
        rowOf(BEACH, '2020-01-03T00:00:00Z'),
        rowOf('mediaasset:default/song', '2020-01-02T00:00:00Z'),
      ];
      await knex('media_runs').insert(rows);
      const store = await RunStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const added = {
        ...{ id: randomUUID(), assetRef: BEACH, workflow: 'thumbnail' },
        ...{ namespace: 'default', temporalId: 'x', startedBy: 'user:a' },
        startedAt: new Date(),
      };
      await store.add(added);

      const idsOf = async (options: { limit: number; assetRef?: string }) =>
        (await store.list(options)).map(({ id }) => id);
      expect(await idsOf({ limit: 9 })).toEqual([
        added.id,
        rows[1].id,
        rows[2].id,
        rows[0].id,
      ]);
      expect(await idsOf({ limit: 2, assetRef: BEACH })).toEqual([
        added.id,
        rows[1].id,
      ]);

      const { id } = rows[0];
      const startedAt = rows[0].started_at.toISOString();
      const failed = {
        ...{ state: 'failed' as const, runId: 'r', startedAt },
        ...{ finishedAt: '2020-01-01T00:01:00.000Z', reason: 'No picture' },
      };
      await store.saveOutcome(id, { state: 'running', runId: 'r', startedAt });
      expect((await store.get(id))?.outcome).toBeUndefined();
      await store.saveOutcome(id, failed);
      await store.saveOutcome(id, { state: 'done', runId: 'r', startedAt });
      expect((await store.get(id))?.outcome).toEqual(failed);

      const unsettled = await store.listUnsettled(
        new Date('2020-01-02T12:00:00Z'),
      );
      expect(unsettled.map(run => run.id).sort()).toEqual(
        [added.id, rows[1].id].sort(),
      );

      // Those of imports and pending runs, that of the scans, and then that of the results.
      await knex.migrate.down({ directory });
      await knex.migrate.down({ directory });
      await knex.migrate.down({ directory });
      await knex.migrate.down({ directory });
      expect(await knex('media_runs').select('id')).toHaveLength(4);
      expect(await knex('media_runs').first()).not.toHaveProperty('state');
    },
  );
});
