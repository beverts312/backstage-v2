import { mockServices, TestDatabases } from '@backstage/backend-test-utils';
import { MIGRATIONS_DIRECTORY } from '../database';
import { ScanStore } from './ScanStore';

jest.setTimeout(60_000);

const place = {
  bucket: 'resource:default/raw',
  folder: 'a/',
  startedBy: 'user:default/jane',
};
const file = (path: string) => ({
  ...{ path, type: 'video' as const, size: 5_000_000_000 },
  updated: '2026-12-01T00:00:00.000Z',
});

describe('ScanStore', () => {
  const databases = TestDatabases.create({ ids: ['POSTGRES_17', 'SQLITE_3'] });

  it.each(databases.eachSupportedId())(
    'keeps scans and what they found, %p',
    async databaseId => {
      const knex = await databases.init(databaseId);
      const scans = await ScanStore.create(
        mockServices.database.mock({ getClient: async () => knex }),
      );
      const started = await Promise.all([
        scans.start(place),
        scans.start(place),
      ]);
      expect(started.map(({ isNew }) => isNew).sort()).toEqual([false, true]);
      const { id } = started[0].scan;
      expect(started[1].scan.id).toBe(id);

      const files = Array.from({ length: 250 }, (_, i) => file(`a/${i}.mp4`));
      const first = { nextToken: 't', seen: 300, files };
      expect(await scans.savePage(id, first)).toBe(true);
      // Something else was faster.
      expect(await scans.savePage(id, first)).toBe(false);
      expect(await scans.get(id)).toMatchObject({
        ...{ state: 'running', seen: 300, found: 250, pageToken: 't' },
      });

      const old = new Date(Date.now() + 1000);
      const claims = await Promise.all([
        scans.claimStale(new Date(0)),
        scans.claimStale(old),
      ]);
      expect(claims.map(claimed => claimed.length)).toEqual([0, 1]);

      const last = { token: 't', seen: 1, files: [file('a/100%_x.mp4')] };
      expect(await scans.savePage(id, last)).toBe(true);
      const done = await scans.get(id);
      expect(done).toMatchObject({ state: 'done', seen: 301, found: 251 });
      expect(done).not.toHaveProperty('pageToken');
      await scans.end(id, 'stopped');
      expect((await scans.get(id))?.state).toBe('done');

      expect(await scans.listFiles(id, { limit: 9, search: '%_X' })).toEqual([
        file('a/100%_x.mp4'),
      ]);
      await scans.forget('resource:default/other', ['a/100%_x.mp4']);
      expect((await scans.get(id))?.found).toBe(251);
      await scans.forget(place.bucket, ['a/100%_x.mp4']);
      expect((await scans.get(id))?.found).toBe(250);

      const { scan: next } = await scans.start(place);
      expect((await scans.list(9)).map(scan => scan.id)).toEqual([next.id]);
      expect(await knex('media_scan_files').select('path')).toEqual([]);
      await scans.prune(old);
      expect(await scans.list(9)).toHaveLength(1);
      await scans.end(next.id, 'failed', 'Gone');
      expect(await scans.get(next.id)).toMatchObject({ reason: 'Gone' });
      await scans.prune(old);
      expect(await scans.list(9)).toEqual([]);

      // Those of imports and pending runs, and then that of the scans.
      await knex.migrate.down({ directory: MIGRATIONS_DIRECTORY });
      await knex.migrate.down({ directory: MIGRATIONS_DIRECTORY });
      await knex.migrate.down({ directory: MIGRATIONS_DIRECTORY });
      expect(await knex.schema.hasTable('media_scans')).toBe(false);
    },
  );
});
